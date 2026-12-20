"use server";

import { z } from "zod";
import { authorize, logActivity } from "@/lib/server/auth";
import { db } from "@/lib/server/db";
import { publishSite, run, UserError } from "@/lib/server/action";

/** Adds photographs (already in the media library) to the end of the Studio. */
export async function addStudioPhotos(mediaIds: string[]) {
  return run(async () => {
    const user = await authorize("content.edit");
    const ids = z.array(z.string().min(1)).min(1).max(100).parse(mediaIds);
    const existing = new Set((await db.studioPhoto.findMany({ where: { mediaId: { in: ids } }, select: { mediaId: true } })).map((r) => r.mediaId));
    const fresh = ids.filter((id) => !existing.has(id));
    if (!fresh.length) return { added: 0 };
    const last = await db.studioPhoto.aggregate({ _max: { sortOrder: true } });
    let order = (last._max.sortOrder ?? 0) + 1;
    await db.studioPhoto.createMany({ data: fresh.map((mediaId) => ({ mediaId, sortOrder: order++ })) });
    await logActivity(user, "studio.add", "StudioPhoto", fresh[0]!, `${user.name} added ${fresh.length} ${fresh.length === 1 ? "photograph" : "photographs"} to the Studio`);
    publishSite();
    return { added: fresh.length };
  });
}

const updateSchema = z.object({
  id: z.string(),
  title: z.string().trim().max(80),
  caption: z.string().trim().max(600),
  location: z.string().trim().max(80),
  series: z.string().trim().max(40),
  isPublished: z.boolean(),
});

export async function updateStudioPhoto(input: z.input<typeof updateSchema>) {
  return run(async () => {
    const user = await authorize("content.edit");
    const s = updateSchema.parse(input);
    await db.studioPhoto.update({
      where: { id: s.id },
      data: { title: s.title || null, caption: s.caption || null, location: s.location || null, series: s.series || null, isPublished: s.isPublished },
    });
    await logActivity(user, "studio.update", "StudioPhoto", s.id, `${user.name} edited ${s.title ? `“${s.title}”` : "a Studio photograph"}`);
    publishSite();
  });
}

/** Saves the order, as dragged. */
export async function reorderStudio(ids: string[]) {
  return run(async () => {
    await authorize("content.edit");
    const list = z.array(z.string()).max(1000).parse(ids);
    await db.$transaction(list.map((id, i) => db.studioPhoto.update({ where: { id }, data: { sortOrder: i + 1 } })));
    publishSite();
  });
}

/** Takes a photograph off the Studio. It stays in the media library. */
export async function removeStudioPhoto(id: string) {
  return run(async () => {
    const user = await authorize("content.edit");
    const row = await db.studioPhoto.findUnique({ where: { id } });
    if (!row) throw new UserError("That photograph is no longer in the Studio.");
    await db.studioPhoto.delete({ where: { id } });
    await logActivity(user, "studio.remove", "StudioPhoto", id, `${user.name} took ${row.title ? `“${row.title}”` : "a photograph"} off the Studio`);
    publishSite();
    const { id: _id, createdAt: _c, updatedAt: _u, ...rest } = row;
    return rest;
  });
}

/** Undo for removeStudioPhoto. */
export async function restoreStudioPhoto(data: { mediaId: string; title: string | null; caption: string | null; location: string | null; series: string | null; isPublished: boolean; sortOrder: number; takenOn: Date | null }) {
  return run(async () => {
    await authorize("content.edit");
    await db.studioPhoto.create({ data });
    publishSite();
  });
}
