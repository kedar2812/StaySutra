import { readFile } from "node:fs/promises";
import sharp from "sharp";
import { authorize, Forbidden } from "@/lib/server/auth";
import { db } from "@/lib/server/db";
import { submissionFile } from "@/lib/server/submissions";

export const runtime = "nodejs";

/**
 * Photos and ownership papers an owner sent, for the signed-in team only.
 * `?w=` gives a smaller, re-encoded picture for the screen. Anything else is a
 * download: a stranger's file is never opened as a page on the dashboard's address.
 */
export async function GET(request: Request, { params }: { params: Promise<{ asset: string }> }) {
  try {
    await authorize("submission.manage");
  } catch (e) {
    return new Response(e instanceof Forbidden ? e.message : "Unauthorised", { status: 401 });
  }
  const { asset } = await params;
  const row = await db.submissionAsset.findUnique({ where: { id: asset } });
  const path = row && submissionFile(row.storageKey);
  const bytes = path ? await readFile(path).catch(() => null) : null;
  if (!row || !bytes) return new Response("Not found", { status: 404 });

  // Never kept by the browser: these are people's papers, and the laptop may be shared.
  const headers = { "cache-control": "private, no-store", "x-content-type-options": "nosniff" };
  const w = Number(new URL(request.url).searchParams.get("w"));
  if (row.kind === "PHOTO" && w) {
    const small = await sharp(bytes).rotate().resize({ width: Math.min(1600, Math.max(64, w)), withoutEnlargement: true }).webp({ quality: 78 }).toBuffer().catch(() => null);
    if (small) return new Response(new Uint8Array(small), { headers: { ...headers, "content-type": "image/webp" } });
  }
  return new Response(new Uint8Array(bytes), {
    headers: { ...headers, "content-type": "application/octet-stream", "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(row.originalName)}` },
  });
}
