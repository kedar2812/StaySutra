import { spawn, type ChildProcess } from "node:child_process";
import { mkdir, open, readdir, rename, rm, stat } from "node:fs/promises";
import { constants, setPriority } from "node:os";
import { join } from "node:path";
import { MAX_VIDEO_BYTES, MAX_VIDEO_MINUTES, MAX_VIDEOS } from "@/lib/video";
import { UserError } from "./action";
import { assertRoom, fileSize } from "./backup/store";
import { db } from "./db";
import { createId } from "./id";
import { safePath, UPLOAD_DIR } from "./storage";

/**
 * Property videos.
 *
 * A phone's video is huge, often in a format half the browsers cannot play,
 * and carries the place it was filmed. So what was uploaded is never what is
 * shown: ffmpeg makes one web-ready copy (H.264, 1080p at most, plays while it
 * loads), takes a cover picture from it, and the original is thrown away.
 *
 * One at a time, at low priority, inside the app: the website comes first. The
 * original waits on disk until its copy is done, so a restart halfway, such as
 * a deploy, only means starting that one again.
 */

const WORK = join(UPLOAD_DIR, "private", "videos");
const ID = /^[a-z0-9]{16,40}$/;
const pathOf = (id: string, ext: "part" | "src") => {
  if (!ID.test(id)) throw new UserError("That upload could not be found. Choose the video again.");
  return join(WORK, `${id}.${ext}`);
};

const state = globalThis as { staysutraVideo?: { running: { id: string; child: ChildProcess | null } | null; progress: Map<string, number> } };
const now = (state.staysutraVideo ??= { running: null, progress: new Map() });

export const videoProgress = (id: string) => now.progress.get(id) ?? 0;

/* — Uploading ———————————————————————————————————————————————————— */

export const videoPartPath = (id: string) => pathOf(id, "part");

export async function beginVideo(propertyId: string, bytes: number): Promise<string> {
  if (!Number.isSafeInteger(bytes) || bytes < 1000) throw new UserError("That file is empty.");
  if (bytes > MAX_VIDEO_BYTES) throw new UserError("That video is over 1 GB. Trim it on your phone first.");
  if ((await db.propertyVideo.count({ where: { propertyId } })) >= MAX_VIDEOS) throw new UserError(`A stay can have ${MAX_VIDEOS} videos. Delete one first.`);
  await mkdir(WORK, { recursive: true });
  await sweep();
  await assertRoom(bytes * 2);
  const id = createId(18);
  await (await open(pathOf(id, "part"), "wx", 0o600)).close();
  return id;
}

/** Everything has arrived: check it really is a video, and put it in the queue. */
export async function acceptVideo(v: { id: string; propertyId: string; name: string; bytes: number }) {
  const part = pathOf(v.id, "part");
  if ((await fileSize(part)) !== v.bytes) throw new UserError("The upload is incomplete. Try it again.");
  if (!(await looksLikeVideo(part))) {
    await rm(part, { force: true });
    throw new UserError("That file is not a video we can read. Use MP4, MOV or WebM.");
  }
  const last = await db.propertyVideo.findFirst({ where: { propertyId: v.propertyId }, orderBy: { sortOrder: "desc" }, select: { sortOrder: true } });
  await rename(part, pathOf(v.id, "src"));
  const key = createId();
  const row = await db.propertyVideo.create({
    data: {
      id: v.id,
      propertyId: v.propertyId,
      originalName: v.name.slice(0, 200),
      storageKey: `media/videos/${key}.mp4`,
      posterKey: `media/videos/${key}.jpg`,
      sortOrder: (last?.sortOrder ?? -1) + 1,
    },
  });
  void work();
  return row;
}

export async function dropPart(id: string) {
  await rm(pathOf(id, "part"), { force: true });
}

/** Uploads nobody finished. */
async function sweep() {
  for (const n of await readdir(WORK).catch(() => [])) {
    const s = await stat(join(WORK, n)).catch(() => null);
    if (n.endsWith(".part") && s && Date.now() - s.mtimeMs > 24 * 3_600_000) await rm(join(WORK, n), { force: true });
  }
}

/** MP4 and MOV say "ftyp" after the first size; WebM opens with the EBML mark. Playlists and the like do neither. */
async function looksLikeVideo(path: string): Promise<boolean> {
  const f = await open(path, "r");
  const b = Buffer.alloc(12);
  await f.read(b, 0, 12, 0);
  await f.close();
  return b.toString("latin1", 4, 8) === "ftyp" || b.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]));
}

/* — Deleting ————————————————————————————————————————————————————— */

export async function removeVideo(id: string) {
  const row = await db.propertyVideo.delete({ where: { id } });
  if (now.running?.id === id) now.running.child?.kill("SIGKILL");
  // Should one still be held open by the converter, work() clears it away in a moment.
  await Promise.all([pathOf(id, "src"), safePath(row.storageKey), safePath(row.posterKey)].map((p) => p && rm(p, { force: true }).catch(() => {})));
  return row;
}

/* — Converting ———————————————————————————————————————————————————— */

/** Starts on whatever is waiting. Safe to call at any time, from anywhere. */
export async function work(): Promise<void> {
  if (now.running) return;
  now.running = { id: "", child: null };
  try {
    for (;;) {
      const next = await db.propertyVideo.findFirst({ where: { status: "PROCESSING" }, orderBy: { createdAt: "asc" } });
      if (!next) return;
      now.running = { id: next.id, child: null };
      const result = await convert(next).catch((e: unknown) => {
        if (!(e instanceof UserError)) console.error("[video] failed", { id: next.id, error: e });
        return { status: "FAILED" as const, error: e instanceof UserError ? e.message : "This video could not be converted. Try saving it as an MP4 and uploading that." };
      });
      now.progress.delete(next.id);
      // updateMany, because it may have been deleted while it was being made.
      const { count } = await db.propertyVideo.updateMany({ where: { id: next.id }, data: result });
      if (result.status === "FAILED" || !count) await Promise.all([next.storageKey, next.posterKey].map((k) => rm(safePath(k)!, { force: true })));
      await rm(pathOf(next.id, "src"), { force: true });
    }
  } catch (e) {
    // The database went away. The row still says PROCESSING, so the next call picks it up.
    console.error("[video] queue stopped", e);
  } finally {
    now.running = null;
  }
}

interface Probe {
  streams?: { codec_type?: string; width?: number; height?: number; color_transfer?: string; disposition?: { attached_pic?: number } }[];
  format?: { duration?: string };
}

/** Only these containers, and only this one file: a crafted video cannot make ffmpeg open anything else. */
const READ_SAFELY = ["-protocol_whitelist", "file", "-format_whitelist", "mov,matroska,webm"];

async function convert(v: { id: string; storageKey: string; posterKey: string }) {
  const src = pathOf(v.id, "src");
  if ((await fileSize(src)) === null) throw new UserError("The uploaded file was lost before it was ready. Upload it again.");
  const out = safePath(v.storageKey)!;
  const poster = safePath(v.posterKey)!;
  await mkdir(join(UPLOAD_DIR, "media", "videos"), { recursive: true });

  const info = JSON.parse(await tool("ffprobe", ["-v", "error", ...READ_SAFELY, "-show_streams", "-show_format", "-of", "json", src])) as Probe;
  const picture = info.streams?.find((s) => s.codec_type === "video" && !s.disposition?.attached_pic);
  const seconds = Number(info.format?.duration);
  if (!picture || !(seconds > 0)) throw new UserError("There is no picture in that file. Choose another video.");
  if (seconds > MAX_VIDEO_MINUTES * 60 + 1) throw new UserError(`That video is ${Math.round(seconds / 60)} minutes long. The limit is ${MAX_VIDEO_MINUTES}.`);

  // iPhones film in HDR by default. Squeezed into ordinary video untouched, it comes out grey.
  const hdr = /^(arib-std-b67|smpte2084)$/.test(picture.color_transfer ?? "");
  const filters = [
    "scale=w='if(gte(iw,ih),min(1920,iw),-2)':h='if(gte(iw,ih),-2,min(1920,ih))'",
    ...(hdr ? ["zscale=t=linear:npl=100", "format=gbrpf32le", "zscale=p=bt709", "tonemap=hable:desat=0", "zscale=t=bt709:m=bt709:r=tv"] : []),
    "scale=trunc(iw/2)*2:trunc(ih/2)*2",
    "format=yuv420p",
  ].join(",");

  await tool(
    "ffmpeg",
    [
      "-v", "error", "-nostdin", "-y", ...READ_SAFELY, "-i", src,
      "-map", "0:v:0", "-map", "0:a:0?", "-map_metadata", "-1", "-map_chapters", "-1", "-sn", "-dn",
      "-vf", filters, "-fpsmax", "30",
      "-c:v", "libx264", "-preset", "veryfast", "-profile:v", "high", "-crf", "23", "-maxrate", "4500k", "-bufsize", "9000k",
      "-c:a", "aac", "-b:a", "128k", "-ac", "2",
      "-movflags", "+faststart", "-threads", "2", "-progress", "pipe:1", "-f", "mp4", out,
    ],
    (line) => {
      const us = /^out_time_us=(\d+)/.exec(line);
      if (us) now.progress.set(v.id, Math.min(0.99, Number(us[1]) / 1e6 / seconds));
    },
  );
  await tool("ffmpeg", ["-v", "error", "-nostdin", "-y", "-ss", String(Math.min(1, seconds / 3)), "-i", out, "-frames:v", "1", "-q:v", "3", "-f", "image2", "-update", "1", poster]);

  const made = JSON.parse(await tool("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_streams", "-show_format", "-of", "json", out])) as Probe;
  return {
    status: "READY" as const,
    error: null,
    width: made.streams![0]!.width!,
    height: made.streams![0]!.height!,
    seconds: Math.max(1, Math.round(Number(made.format?.duration))),
    sizeBytes: (await fileSize(out)) ?? 0,
  };
}

function tool(name: "ffmpeg" | "ffprobe", args: string[], onLine?: (line: string) => void): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(name, args, { stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
    if (now.running) now.running.child = child;
    try {
      if (child.pid) setPriority(child.pid, constants.priority.PRIORITY_LOW);
    } catch {
      // Not allowed to: it runs at normal priority, which is only less polite.
    }
    // Ten minutes of video takes well under this; anything longer is stuck.
    const limit = setTimeout(() => child.kill("SIGKILL"), 60 * 60_000);
    let out = "";
    let err = "";
    child.stdout.on("data", (d: Buffer) => {
      if (onLine) d.toString().split("\n").forEach(onLine);
      else out += d;
    });
    child.stderr.on("data", (d: Buffer) => (err = (err + d).slice(-2000)));
    child.on("error", (e) => {
      clearTimeout(limit);
      reject(e);
    });
    child.on("close", (code) => {
      clearTimeout(limit);
      if (code === 0) resolve(out);
      else reject(new Error(`${name} ended with ${code}: ${err}`));
    });
  });
}
