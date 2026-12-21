import { NextResponse } from "next/server";
import { authorize, Forbidden, logActivity } from "@/lib/server/auth";
import { addPhoto, UnreadablePhoto } from "@/lib/server/photos";
import { mediaUrl } from "@/lib/media";

export const runtime = "nodejs";

const MAX_BYTES = 25 * 1024 * 1024;

/**
 * Image upload — one file per request, so the dashboard can show honest
 * per-file progress and a slow phone connection loses one photo, not twelve.
 * lib/server/photos.ts does the resizing and strips the metadata.
 */
export async function POST(request: Request) {
  let user;
  try {
    user = await authorize("media.edit");
  } catch (e) {
    return NextResponse.json({ error: e instanceof Forbidden ? e.message : "Unauthorised" }, { status: 401 });
  }

  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  const folder = String(form?.get("folder") ?? "").slice(0, 60) || null;
  if (!(file instanceof File)) return NextResponse.json({ error: "No file" }, { status: 400 });
  if (file.size > MAX_BYTES) return NextResponse.json({ error: "That photo is over 25 MB" }, { status: 413 });

  const bytes = Buffer.from(await file.arrayBuffer());
  let media;
  try {
    media = await addPhoto(bytes, { name: file.name, folder, userId: user.id });
  } catch (e) {
    if (e instanceof UnreadablePhoto) return NextResponse.json({ error: "That file could not be read as a photo. JPEG, PNG or WebP work best." }, { status: 415 });
    console.error("[media] could not save a photo", e);
    return NextResponse.json({ error: "The photo could not be saved. Try again in a minute." }, { status: 500 });
  }
  await logActivity(user, "media.upload", "Media", media.id, `${user.name} uploaded ${file.name}`);

  return NextResponse.json({
    id: media.id,
    src: mediaUrl(media.storageKey),
    width: media.width,
    height: media.height,
    alt: media.alt,
    originalName: media.originalName,
  });
}
