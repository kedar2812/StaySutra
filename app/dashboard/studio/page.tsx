import { requireUser } from "@/lib/server/auth";
import { db } from "@/lib/server/db";
import { mediaUrl } from "@/lib/media";
import { StudioBoard, type StudioRow } from "./StudioBoard";

export const metadata = { title: "Studio" };

export default async function StudioAdminPage() {
  await requireUser("content.edit");
  const rows = await db.studioPhoto.findMany({ orderBy: [{ sortOrder: "asc" }, { createdAt: "desc" }], include: { media: true } });
  const photos: StudioRow[] = rows.map((r) => ({
    id: r.id,
    mediaId: r.mediaId,
    src: mediaUrl(r.media.storageKey),
    alt: r.media.alt,
    width: r.media.width,
    height: r.media.height,
    title: r.title ?? "",
    caption: r.caption ?? "",
    location: r.location ?? "",
    series: r.series ?? "",
    isPublished: r.isPublished,
  }));
  return <StudioBoard initial={photos} />;
}
