"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { authorize, logActivity } from "@/lib/server/auth";
import { db } from "@/lib/server/db";
import { publishSite, run, UserError } from "@/lib/server/action";
import { leaveRedirect } from "@/lib/server/redirects";
import { parseProse, toPlainText } from "@/lib/prose";

const schema = z.object({
  id: z.string(),
  title: z.string().trim().min(4, "Give it a title").max(110),
  slug: z.string().trim().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Lowercase letters, numbers and hyphens").max(90),
  excerpt: z.string().trim().min(20, "A sentence or two for the card").max(240),
  body: z.string().max(40_000),
  categoryId: z.string().nullable(),
  destinationSlugs: z.array(z.string()),
  authorName: z.string().trim().min(2, "Who wrote it?").max(60),
  coverMediaId: z.string().nullable(),
  readMinutesSet: z.number().int().min(1, "At least a minute").max(120).nullable(),
  metaTitle: z.string().trim().max(70),
  metaDescription: z.string().trim().max(170),
});

export async function saveStory(input: z.input<typeof schema>) {
  return run(async () => {
    const user = await authorize("story.edit");
    const s = schema.parse(input);
    const words = toPlainText(parseProse(s.body)).split(/\s+/).filter(Boolean).length;
    const readMinutes = s.readMinutesSet ?? Math.max(1, Math.round(words / 220));
    const holder = await db.story.findUnique({ where: { slug: s.slug }, select: { id: true } });
    if (holder && holder.id !== s.id) throw new UserError("Another story already uses this web address, or did before it was deleted. Change it a little.");
    const before = await db.story.findUniqueOrThrow({ where: { id: s.id } });
    await keepVersion(before, s, user.name);
    if (before.slug !== s.slug && before.status === "PUBLISHED") await db.$transaction((tx) => leaveRedirect(tx, "story", before.slug, s.slug));
    await db.story.update({
      where: { id: s.id },
      data: {
        title: s.title,
        slug: s.slug,
        excerpt: s.excerpt,
        bodyText: s.body,
        bodyHtml: "",
        categoryId: s.categoryId,
        destinationIds: s.destinationSlugs,
        authorName: s.authorName,
        coverMediaId: s.coverMediaId,
        readMinutes,
        readMinutesSet: s.readMinutesSet,
        metaTitle: s.metaTitle || null,
        metaDescription: s.metaDescription || null,
      },
    });
    await logActivity(user, "story.update", "Story", s.id, `${user.name} edited “${s.title}”`);
    publishSite();
    return { savedAt: new Date().toISOString(), readMinutes };
  });
}

const KEEP = 10;
/** A draft saves itself every few seconds; one version per sitting is enough. */
const VERSION_GAP_MS = 10 * 60_000;

/** Puts the story as it was aside before an edit changes it. */
async function keepVersion(before: { id: string; title: string; excerpt: string; bodyText: string }, next: { title: string; excerpt: string; body: string }, by: string) {
  if (!before.bodyText.trim() || (before.title === next.title && before.excerpt === next.excerpt && before.bodyText === next.body)) return;
  const [last] = await db.storyRevision.findMany({ where: { storyId: before.id }, orderBy: { createdAt: "desc" }, take: 1, select: { createdAt: true } });
  if (last && Date.now() - last.createdAt.getTime() < VERSION_GAP_MS) return;
  await db.storyRevision.create({ data: { storyId: before.id, savedBy: by, data: { title: before.title, excerpt: before.excerpt, body: before.bodyText } } });
  const old = await db.storyRevision.findMany({ where: { storyId: before.id }, orderBy: { createdAt: "desc" }, skip: KEEP, select: { id: true } });
  if (old.length) await db.storyRevision.deleteMany({ where: { id: { in: old.map((o) => o.id) } } });
}

export async function storyVersions(id: string) {
  return run(async () => {
    await authorize("story.edit");
    const rows = await db.storyRevision.findMany({ where: { storyId: id }, orderBy: { createdAt: "desc" } });
    return rows.map((r) => ({ id: r.id, at: r.createdAt.toISOString(), by: r.savedBy, ...(r.data as { title: string; excerpt: string; body: string }) }));
  });
}

/** Publishes now, or at `at` when that is still to come. */
export async function setStoryStatus(id: string, publish: boolean, at?: string) {
  return run(async () => {
    const user = await authorize("story.edit");
    const s = await db.story.findUniqueOrThrow({ where: { id } });
    const now = new Date();
    const when = at ? new Date(at) : null;
    if (publish) {
      const missing = [
        ...(s.title.trim().length < 4 || s.title === "Untitled story" ? ["give it a title"] : []),
        ...(s.excerpt.trim().length < 20 ? ["write the card excerpt"] : []),
        ...(toPlainText(parseProse(s.bodyText)).length < 200 ? ["write the story, at least a few paragraphs"] : []),
      ];
      if (missing.length) throw new UserError(`Before it can go live: ${missing.join(", ")}.`);
      if (when && (Number.isNaN(when.getTime()) || when.getTime() < now.getTime() + 60_000)) throw new UserError("Pick a time that is still to come.");
    }
    const publishedAt = !publish ? (s.publishedAt && s.publishedAt > now ? null : s.publishedAt) : (when ?? (s.publishedAt && s.publishedAt < now ? s.publishedAt : now));
    await db.story.update({ where: { id }, data: { status: publish ? "PUBLISHED" : "DRAFT", publishedAt } });
    await logActivity(user, publish ? (when ? "story.schedule" : "story.publish") : "story.unpublish", "Story", id, `${user.name} ${publish ? (when ? "scheduled" : "published") : "unpublished"} “${s.title}”`);
    publishSite();
    return { status: publish ? "PUBLISHED" : "DRAFT", publishedAt: publishedAt?.toISOString() ?? null };
  });
}

export async function createStory() {
  const user = await authorize("story.edit");
  const s = await db.story.create({
    data: { title: "Untitled story", slug: `story-${Date.now().toString(36)}`, excerpt: "", bodyHtml: "", bodyText: "", authorName: user.name },
  });
  redirect(`/dashboard/stories/${s.id}`);
}

export async function deleteStory(id: string, restore = false) {
  return run(async () => {
    const user = await authorize("story.edit");
    const s = await db.story.update({ where: { id }, data: { deletedAt: restore ? null : new Date(), ...(restore ? {} : { status: "DRAFT" as const }) } });
    await logActivity(user, "story.delete", "Story", id, `${user.name} ${restore ? "restored" : "deleted"} “${s.title}”`);
    publishSite();
  });
}
