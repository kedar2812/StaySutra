import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { Readable } from "node:stream";
import { byteRange } from "@/lib/server/range";
import { readUpload, safePath } from "@/lib/server/storage";

export const runtime = "nodejs";

const TYPES: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  avif: "image/avif",
};

/**
 * Streams media-library uploads from UPLOAD_DIR/media — and only from there.
 * Owner-submission photos and documents sit beside it under submissions/ and
 * are never reachable through this route. Keys are random ids, so they never
 * change and can be cached for a year.
 */
export async function GET(request: Request, { params }: { params: Promise<{ key: string[] }> }) {
  const { key } = await params;
  if (key.some((k) => k === ".." || k.includes("\\"))) return new Response("Not found", { status: 404 });
  const path = `media/${key.join("/")}`;
  if (path.endsWith(".mp4")) return video(path, request.headers.get("range"));
  const type = TYPES[path.split(".").pop()?.toLowerCase() ?? ""];
  if (!type) return new Response("Not found", { status: 404 });
  const file = await readUpload(path);
  if (!file) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(file.bytes), {
    headers: {
      "content-type": type,
      "cache-control": "public, max-age=31536000, immutable",
      "last-modified": file.modified.toUTCString(),
    },
  });
}

/** Sent in the parts the player asks for, straight from the disk: Safari plays nothing without this, and seeking needs it. */
async function video(key: string, asked: string | null) {
  const path = safePath(key);
  const info = path ? await stat(path).catch(() => null) : null;
  if (!path || !info?.isFile()) return new Response("Not found", { status: 404 });
  const headers: Record<string, string> = {
    "content-type": "video/mp4",
    "accept-ranges": "bytes",
    "cache-control": "public, max-age=31536000, immutable",
    "last-modified": info.mtime.toUTCString(),
  };
  const range = byteRange(asked, info.size);
  if (range === "bad") return new Response(null, { status: 416, headers: { ...headers, "content-range": `bytes */${info.size}` } });
  const { start, end } = range ?? { start: 0, end: info.size - 1 };
  headers["content-length"] = String(end - start + 1);
  if (range) headers["content-range"] = `bytes ${start}-${end}/${info.size}`;
  return new Response(Readable.toWeb(createReadStream(path, { start, end })) as ReadableStream, { status: range ? 206 : 200, headers });
}
