import { requireUser } from "@/lib/server/auth";
import { db } from "@/lib/server/db";
import { ReviewBoard, type AdminReview } from "./ReviewBoard";

export const metadata = { title: "Reviews" };

export default async function ReviewsPage() {
  await requireUser("enquiry.manage");
  const [rows, properties, invites] = await Promise.all([
    db.review.findMany({ orderBy: { createdAt: "desc" }, take: 500, include: { property: { select: { id: true, name: true, slug: true } } } }),
    db.property.findMany({ where: { deletedAt: null }, orderBy: { name: "asc" }, select: { id: true, name: true, ratingValue: true, ratingCount: true } }),
    db.reviewInvite.count({ where: { usedAt: null, expiresAt: { gt: new Date() } } }),
  ]);
  const reviews: AdminReview[] = rows.map((r) => ({
    id: r.id,
    authorName: r.authorName,
    city: r.city,
    rating: r.rating,
    title: r.title,
    body: r.body,
    ridingWith: r.ridingWith,
    stayedOn: r.stayedOn?.toISOString().slice(0, 7) ?? null,
    source: r.source,
    isVerified: r.isVerified,
    isPublished: r.isPublished,
    isFeatured: r.isFeatured,
    rejected: Boolean(r.rejectedAt),
    reply: r.reply,
    createdAt: r.createdAt.toISOString(),
    property: r.property,
  }));
  return (
    <ReviewBoard
      reviews={reviews}
      properties={properties.map((p) => ({ id: p.id, name: p.name, rating: p.ratingValue === null ? null : Number(p.ratingValue), count: p.ratingCount ?? 0 }))}
      openInvites={invites}
    />
  );
}
