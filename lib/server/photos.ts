import sharp from "sharp";
import { db } from "./db";
import { saveUpload } from "./storage";

/** The file is not a picture that can be read. Anything else that goes wrong is ours. */
export class UnreadablePhoto extends Error {}

/**
 * Turns an uploaded picture into a library photo: the right way up, at most
 * 2400px (4096px for the Studio portfolio), re-encoded as a progressive JPEG
 * and stripped of its metadata, including the GPS position a phone writes into
 * every photo.
 */
export async function addPhoto(bytes: Buffer, about: { name: string; folder: string | null; alt?: string; userId: string }) {
  // Studio photographs are opened full screen and zoomed, so they keep far more.
  const master = about.folder === "Studio" ? { edge: 4096, quality: 90 } : { edge: 2400, quality: 82 };
  const { data, info } = await sharp(bytes, { failOn: "error" })
    .rotate()
    .resize({ width: master.edge, height: master.edge, fit: "inside", withoutEnlargement: true })
    .jpeg({ quality: master.quality, mozjpeg: true, progressive: true, chromaSubsampling: master.quality >= 90 ? "4:4:4" : "4:2:0" })
    .toBuffer({ resolveWithObject: true })
    .catch((e) => {
      throw new UnreadablePhoto(String(e).slice(0, 200));
    });
  const storageKey = await saveUpload(data, "jpg");
  return db.media.create({
    data: {
      storageKey,
      originalName: about.name.slice(0, 200),
      mimeType: "image/jpeg",
      width: info.width,
      height: info.height,
      sizeBytes: info.size,
      alt: about.alt ?? "",
      folder: about.folder,
      uploadedById: about.userId,
    },
  });
}
