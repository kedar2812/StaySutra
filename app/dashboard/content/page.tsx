import { requireUser } from "@/lib/server/auth";
import { db } from "@/lib/server/db";
import { getContent } from "@/lib/content";
import { getAt, IMAGE_SLOTS, SECTIONS } from "@/lib/cms/sections";
import { mediaUrl } from "@/lib/media";
import { websiteUrl } from "@/lib/site";
import { ContentEditor } from "./ContentEditor";

export const metadata = { title: "Site content" };

export default async function ContentPage() {
  await requireUser("content.edit");
  const [{ site }, edited, slotRow, stays] = await Promise.all([
    getContent(),
    db.siteSection.findMany({ select: { key: true, updatedAt: true } }),
    db.siteSetting.findUnique({ where: { key: "imageSlots" } }),
    db.property.findMany({
      where: { status: "PUBLISHED", deletedAt: null },
      orderBy: [{ featureOrder: { sort: "asc", nulls: "last" } }, { name: "asc" }],
      select: { id: true, name: true, featured: true, destination: { select: { name: true } }, images: { take: 1, orderBy: [{ isCover: "desc" }, { sortOrder: "asc" }], select: { media: { select: { storageKey: true } } } } },
    }),
  ]);
  const slotIds = (slotRow?.value as Record<string, string>) ?? {};
  const media = await db.media.findMany({ where: { id: { in: Object.values(slotIds) } } });
  const byId = new Map(media.map((m) => [m.id, m]));

  return (
    <ContentEditor
      website={websiteUrl()}
      stays={stays.map((p) => ({ id: p.id, name: p.name, place: p.destination.name, featured: p.featured, cover: p.images[0] ? mediaUrl(p.images[0].media.storageKey) : null }))}
      sections={SECTIONS.map((s) => ({
        def: s,
        values: getAt(site, s.key) as Record<string, unknown>,
        editedAt: edited.find((e) => e.key === s.key)?.updatedAt.toISOString() ?? null,
      }))}
      slots={IMAGE_SLOTS.map((s) => {
        const m = slotIds[s.key] ? byId.get(slotIds[s.key]!) : undefined;
        return { ...s, media: m ? { id: m.id, src: mediaUrl(m.storageKey), alt: m.alt } : null };
      })}
    />
  );
}
