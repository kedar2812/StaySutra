import { unstable_cache } from "next/cache";
import { db, hasDatabase } from "./server/db";
import { mediaUrl } from "./media";
import { CONTENT_TAG } from "./content";
import seed from "@/content/studio.json";

/**
 * The Studio portfolio — the owner's photography.
 *
 * From the database when there is one (Dashboard → Studio). Until the owner
 * has published a single photograph of their own — and on the Vercel demo,
 * which has no database — the page shows a placeholder set drawn from the
 * site's existing photography (content/studio.json), so it is never empty.
 */
export interface StudioItem {
  id: string;
  /** The master file: full quality, opened in the viewer. */
  src: string;
  width: number;
  height: number;
  alt: string;
  title: string | null;
  caption: string | null;
  location: string | null;
  series: string | null;
}

const fallback = (): StudioItem[] => (seed.photos as StudioItem[]).map((p) => ({ ...p }));

async function load(): Promise<{ photos: StudioItem[]; placeholder: boolean }> {
  if (!hasDatabase()) return { photos: fallback(), placeholder: true };
  try {
    const rows = await db.studioPhoto.findMany({
      where: { isPublished: true },
      orderBy: [{ sortOrder: "asc" }, { createdAt: "desc" }],
      include: { media: true },
    });
    if (!rows.length) return { photos: fallback(), placeholder: true };
    return {
      placeholder: false,
      photos: rows.map((r) => ({
        id: r.id,
        src: mediaUrl(r.media.storageKey),
        width: r.media.width,
        height: r.media.height,
        alt: r.media.alt || r.title || "Photograph",
        title: r.title,
        caption: r.caption,
        location: r.location,
        series: r.series,
      })),
    };
  } catch (error) {
    console.error("[studio] falling back to the placeholder set", error);
    return { photos: fallback(), placeholder: true };
  }
}

/** Cached with the rest of the site's content; every Studio save revalidates it. */
export function getStudio() {
  return unstable_cache(load, ["studio"], { tags: [CONTENT_TAG], revalidate: 3600 })();
}
