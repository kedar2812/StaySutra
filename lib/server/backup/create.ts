import { createHash } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { readdir, readFile, rename, rm, stat } from "node:fs/promises";
import { join } from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { ZipFile } from "yazl";
import { SITE_URL } from "@/lib/site";
import { ENQUIRY_LOG } from "../enquiry-log";
import { UPLOAD_DIR } from "../storage";
import { assertRoom, BACKUP_DIR, fileSize, photoPath, tidy } from "./store";
import { db, delegate, readTable, TABLES, userNames, write, type Names, type Row } from "./tables";

export const FORMAT = "staysutra-backup";
export const VERSION = 1;

export interface FileEntry {
  /** Path inside the zip. */
  path: string;
  /** Where it lives on the server. */
  key: string;
  bytes: number;
  sha256: string;
}

export interface Manifest {
  format: typeof FORMAT;
  version: number;
  createdAt: string;
  createdBy: string;
  site: string;
  photosIncluded: boolean;
  counts: Record<string, number>;
  files: FileEntry[];
}

export type Progress = (step: string, done: number, total: number) => void;

const README = `StaySutra backup

To restore it: dashboard, Settings, Backups, Import a backup. Choose this zip as it is, without unpacking it.

photos/       every photo in the media library, in its folders
videos/       every property video and its cover picture
submissions/  photos and documents sent through "List your property"
data/         everything else, one record per line
manifest.json what is inside, used to check nothing was damaged

Sign-in accounts and passwords are not in here.
This file holds guests' names and phone numbers. Keep it somewhere private.
`;

const safeName = (s: string) => s.normalize("NFKD").replace(/[^\w .()-]+/g, "").replace(/\.{2,}/g, ".").replace(/^[. ]+|[. ]+$/g, "").slice(0, 80) || "Photo";

/**
 * Writes everything to one zip on the server's disk, then hands back its name.
 * Making it first, rather than sending it as it is made, means the download
 * has a known size and the browser can show real progress.
 */
export async function createBackup({ kind, by, onProgress }: { kind: "full" | "safety"; by: string; onProgress?: Progress }): Promise<{ name: string; bytes: number }> {
  await tidy();
  const names: Names = new Map([["user", await userNames(db)]]);
  const data = new Map<string, Row[]>();
  for (const t of TABLES.filter((t) => !t.log)) data.set(t.name, (await readTable(db, t, names)).map((r) => r.rec));
  // A video still being converted has no file to go with it yet.
  data.set("propertyVideo", data.get("propertyVideo")!.filter((v) => v.status === "READY"));

  const files = kind === "full" ? await filesToPack(data.get("media")!, data.get("propertyVideo")!) : [];
  const total = files.reduce((n, f) => n + f.bytes, 0);
  await assertRoom(total);

  const now = new Date();
  const stamp = new Intl.DateTimeFormat("sv-SE", { dateStyle: "short", timeStyle: "medium", timeZone: "Asia/Kolkata" }).format(now).replace(" ", "-").replace(/:/g, "");
  const base = `staysutra-${kind === "full" ? "backup" : "before-import"}-${stamp}`;
  let name = `${base}.zip`;
  for (let n = 2; (await fileSize(join(BACKUP_DIR, name))) !== null; n++) name = `${base}-${n}.zip`;
  const path = join(BACKUP_DIR, name);

  const zip = new ZipFile();
  const out = pipeline(zip.outputStream, createWriteStream(`${path}.partial`, { mode: 0o600 }));
  // Seen here as well as below, so a full disk is reported rather than waited on.
  let broken: unknown;
  out.catch((e) => (broken = e));

  try {
    zip.addBuffer(Buffer.from(README), "README.txt");
    const counts: Record<string, number> = {};
    for (const t of TABLES) {
      counts[t.name] = 0;
      const rows = t.log ? pages(t.name, names) : data.get(t.name)!;
      await add(zip, `data/${t.name}.ndjson`, Readable.from(lines(rows, () => counts[t.name]!++)), true, () => broken);
    }
    const log = await readFile(ENQUIRY_LOG).catch(() => Buffer.alloc(0));
    zip.addBuffer(log, "data/submissions.ndjson");
    counts.submissions = log.length ? log.toString("utf8").split("\n").filter(Boolean).length : 0;

    const packed: FileEntry[] = [];
    let done = 0;
    for (const f of files) {
      onProgress?.("Packing photos and videos", done, total);
      const hash = createHash("sha256");
      let bytes = 0;
      const meter = new Transform({
        transform(chunk: Buffer, _enc, cb) {
          hash.update(chunk);
          bytes += chunk.length;
          cb(null, chunk);
        },
      });
      const source = createReadStream(f.from);
      source.on("error", (e) => meter.destroy(e));
      // Photos are compressed already; squeezing them again only costs time.
      await add(zip, f.path, source.pipe(meter), false, () => broken);
      done += bytes;
      packed.push({ path: f.path, key: f.key, bytes, sha256: hash.digest("hex") });
    }
    onProgress?.("Finishing", total, total);

    const manifest: Manifest = { format: FORMAT, version: VERSION, createdAt: now.toISOString(), createdBy: by, site: SITE_URL, photosIncluded: kind === "full", counts, files: packed };
    zip.addBuffer(Buffer.from(JSON.stringify(manifest)), "manifest.json");
    zip.end();
    await out;
    await rename(`${path}.partial`, path);
  } catch (e) {
    (zip.outputStream as Readable).destroy();
    await rm(`${path}.partial`, { force: true });
    throw broken ?? e;
  }
  await tidy();
  return { name, bytes: (await stat(path)).size };
}

/** Adds one entry and waits until it has been read through, so only one file is open at a time. */
function add(zip: ZipFile, path: string, stream: Readable, compress: boolean, broken: () => unknown) {
  return new Promise<void>((resolve, reject) => {
    const watch = setInterval(() => broken() && finish(broken()), 500);
    const finish = (e?: unknown) => {
      clearInterval(watch);
      if (e) {
        stream.destroy();
        reject(e);
      } else resolve();
    };
    stream.once("end", () => finish());
    stream.once("error", finish);
    zip.addReadStream(stream, path, { compress });
  });
}

async function* lines(rows: Iterable<Row> | AsyncIterable<Row>, count: () => void) {
  let batch = "";
  for await (const r of rows) {
    count();
    batch += `${JSON.stringify(r)}\n`;
    if (batch.length > 65_536) {
      yield Buffer.from(batch);
      batch = "";
    }
  }
  if (batch) yield Buffer.from(batch);
}

/** A long history, a page at a time, so it never has to fit in memory. */
async function* pages(name: string, names: Names): AsyncGenerator<Row> {
  const table = TABLES.find((t) => t.name === name)!;
  let after: string | undefined;
  for (;;) {
    const rows = await delegate(db, table.model).findMany({ orderBy: { id: "asc" }, take: 2000, ...(after ? { cursor: { id: after }, skip: 1 } : {}) });
    for (const r of rows) yield write(table, r, names);
    if (rows.length < 2000) return;
    after = rows.at(-1)!.id as string;
  }
}

async function filesToPack(media: Row[], videos: Row[]) {
  const files: { from: string; path: string; key: string; bytes: number }[] = [];
  const used = new Set<string>();
  const wanted = [
    ...media.map((m) => ({ key: String(m.storageKey), folder: `photos/${safeName(String(m.folder ?? "Library"))}`, name: m.originalName })),
    ...videos.flatMap((v) => [v.storageKey, v.posterKey].map((k) => ({ key: String(k), folder: `videos/${safeName(String(v.propertyId ?? "Video"))}`, name: v.title ?? v.originalName }))),
  ];
  for (const { key, folder, name } of wanted) {
    const from = photoPath(key);
    const bytes = await fileSize(from);
    if (!from || bytes === null) {
      console.warn("[backup] file missing from disk, left out", { key });
      continue;
    }
    const ext = key.split(".").pop()!;
    const base = `${folder}/${safeName(String(name ?? "Photo").replace(/\.\w+$/, ""))}`;
    let path = `${base}.${ext}`;
    for (let n = 2; used.has(path.toLowerCase()); n++) path = `${base} (${n}).${ext}`;
    used.add(path.toLowerCase());
    files.push({ from, path, key, bytes });
  }
  const root = join(UPLOAD_DIR, "submissions");
  for (const entry of await readdir(root, { recursive: true, withFileTypes: true }).catch(() => [])) {
    if (!entry.isFile()) continue;
    const from = join(entry.parentPath, entry.name);
    const key = `submissions/${from.slice(root.length + 1).replaceAll("\\", "/")}`;
    files.push({ from, path: key, key, bytes: (await stat(from)).size });
  }
  return files;
}
