import { mediaUrl } from "@/lib/media";
import type { StayVideo } from "@/lib/types";
import { db, hasDatabase } from "./db";

/**
 * The videos a stay shows. Read fresh, not through the content cache: a video
 * becomes ready in the background, with no request around to clear a cache.
 */
export async function stayVideos(propertyId: string): Promise<StayVideo[]> {
  if (!hasDatabase()) return [];
  const rows = await db.propertyVideo
    .findMany({ where: { propertyId, status: "READY" }, orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] })
    .catch((e: unknown) => {
      console.error("[stay-videos]", e);
      return [];
    });
  return rows.map((v) => ({ title: v.title, src: mediaUrl(v.storageKey), poster: mediaUrl(v.posterKey), width: v.width, height: v.height, seconds: v.seconds, added: v.createdAt.toISOString() }));
}
