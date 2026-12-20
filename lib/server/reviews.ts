import { createHash, randomBytes } from "node:crypto";
import { unstable_cache } from "next/cache";
import { db, hasDatabase } from "./db";
import { CONTENT_TAG } from "@/lib/content";

/**
 * Guest reviews — the server side shared by the dashboard, the invite page
 * and the public site.
 *
 * A guest reviews a stay through a private link (ReviewInvite): single use,
 * valid for 60 days, made by the team after a confirmed stay. Only the
 * SHA-256 of the token is stored. A review is private until the team
 * publishes it; publishing recomputes the property's rating, which the cards,
 * the stay page and the structured data all read.
 */

export const INVITE_DAYS = 60;
const hash = (t: string) => createHash("sha256").update(t).digest("hex");

export async function createInvite(input: { propertyId: string; guestName: string; enquiryId?: string | null }) {
  const token = randomBytes(24).toString("base64url");
  await db.reviewInvite.create({
    data: {
      tokenHash: hash(token),
      propertyId: input.propertyId,
      guestName: input.guestName.slice(0, 80),
      enquiryId: input.enquiryId ?? null,
      expiresAt: new Date(Date.now() + INVITE_DAYS * 86_400_000),
    },
  });
  return token;
}

export type InviteState =
  | { ok: true; invite: { id: string; guestName: string; propertyId: string; enquiryId: string | null }; property: { name: string; slug: string; image: string | null } }
  | { ok: false; reason: "missing" | "used" | "expired" };

export async function readInvite(token: string): Promise<InviteState> {
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) return { ok: false, reason: "missing" };
  const invite = await db.reviewInvite.findUnique({ where: { tokenHash: hash(token) } });
  if (!invite) return { ok: false, reason: "missing" };
  if (invite.usedAt) return { ok: false, reason: "used" };
  if (invite.expiresAt < new Date()) return { ok: false, reason: "expired" };
  const property = await db.property.findUnique({
    where: { id: invite.propertyId },
    select: { name: true, slug: true, images: { take: 1, orderBy: [{ isCover: "desc" }, { sortOrder: "asc" }], include: { media: true } } },
  });
  if (!property) return { ok: false, reason: "missing" };
  const cover = property.images[0]?.media.storageKey ?? null;
  return {
    ok: true,
    invite: { id: invite.id, guestName: invite.guestName, propertyId: invite.propertyId, enquiryId: invite.enquiryId },
    property: { name: property.name, slug: property.slug, image: cover ? (cover.startsWith("/") ? cover : `/library/${cover.replace(/^media\//, "")}`) : null },
  };
}

/** Marks the invite used and stores the review, in one transaction. */
export async function submitInvitedReview(
  token: string,
  r: { rating: number; title: string; body: string; authorName: string; city: string; ridingWith: string; stayedOn: string | null },
) {
  const state = await readInvite(token);
  if (!state.ok) return state;
  const review = await db.$transaction(async (tx) => {
    const claimed = await tx.reviewInvite.updateMany({ where: { id: state.invite.id, usedAt: null }, data: { usedAt: new Date() } });
    if (!claimed.count) return null;
    const created = await tx.review.create({
      data: {
        propertyId: state.invite.propertyId,
        enquiryId: state.invite.enquiryId,
        authorName: r.authorName,
        rating: r.rating,
        title: r.title || null,
        body: r.body,
        city: r.city || null,
        ridingWith: r.ridingWith || null,
        stayedOn: r.stayedOn ? new Date(`${r.stayedOn}-01T00:00:00Z`) : null,
        source: "STAYSUTRA",
        isVerified: true,
        isPublished: false,
      },
    });
    await tx.reviewInvite.update({ where: { id: state.invite.id }, data: { reviewId: created.id } });
    return created;
  });
  if (!review) return { ok: false as const, reason: "used" as const };
  await db.activityLog.create({
    data: { action: "review.submit", entity: "Review", entityId: review.id, summary: `${r.authorName} reviewed ${state.property.name} (${r.rating}★) — waiting to be published` },
  });
  return { ok: true as const, property: state.property };
}

/** Keeps Property.ratingValue / ratingCount equal to its published reviews. */
export async function recomputeRating(propertyId: string) {
  const agg = await db.review.aggregate({ where: { propertyId, isPublished: true }, _avg: { rating: true }, _count: { _all: true } });
  const count = agg._count._all;
  await db.property.update({
    where: { id: propertyId },
    data: { ratingCount: count || null, ratingValue: count ? Math.round((agg._avg.rating ?? 0) * 10) / 10 : null },
  });
}

/* — Public reads ——————————————————————————————————————————————————— */

export interface PublicReview {
  id: string;
  authorName: string;
  city: string | null;
  rating: number;
  title: string | null;
  body: string;
  ridingWith: string | null;
  stayedOn: string | null;
  source: string;
  isVerified: boolean;
  reply: string | null;
  property: { name: string; slug: string };
}

const toPublic = (r: {
  id: string;
  authorName: string;
  city: string | null;
  rating: number;
  title: string | null;
  body: string;
  ridingWith: string | null;
  stayedOn: Date | null;
  source: string;
  isVerified: boolean;
  reply: string | null;
  property: { name: string; slug: string };
}): PublicReview => ({ ...r, stayedOn: r.stayedOn?.toISOString().slice(0, 7) ?? null });

const SELECT = {
  id: true,
  authorName: true,
  city: true,
  rating: true,
  title: true,
  body: true,
  ridingWith: true,
  stayedOn: true,
  source: true,
  isVerified: true,
  reply: true,
  property: { select: { name: true, slug: true } },
} as const;

export async function publishedReviews(propertyId: string): Promise<PublicReview[]> {
  const rows = await db.review.findMany({ where: { propertyId, isPublished: true }, orderBy: [{ isFeatured: "desc" }, { createdAt: "desc" }], take: 60, select: SELECT });
  return rows.map(toPublic);
}

/** For the homepage: the reviews the team chose to feature, else the best recent ones. */
export async function featuredReviews(): Promise<PublicReview[]> {
  const featured = await db.review.findMany({ where: { isPublished: true, isFeatured: true }, orderBy: { createdAt: "desc" }, take: 9, select: SELECT });
  if (featured.length >= 3) return featured.map(toPublic);
  const more = await db.review.findMany({
    where: { isPublished: true, rating: { gte: 4 }, id: { notIn: featured.map((f) => f.id) } },
    orderBy: [{ rating: "desc" }, { createdAt: "desc" }],
    take: 9 - featured.length,
    select: SELECT,
  });
  return [...featured, ...more].map(toPublic);
}

/** Cached with the site's content; publishing or unpublishing revalidates it. */
export function stayReviews(propertyId: string): Promise<PublicReview[]> {
  if (!hasDatabase()) return Promise.resolve([]);
  return unstable_cache(() => publishedReviews(propertyId).catch(() => []), ["reviews", propertyId], { tags: [CONTENT_TAG], revalidate: 3600 })();
}

export function homeReviews(): Promise<PublicReview[]> {
  if (!hasDatabase()) return Promise.resolve([]);
  return unstable_cache(() => featuredReviews().catch(() => []), ["reviews-home"], { tags: [CONTENT_TAG], revalidate: 3600 })();
}
