import { requireUser } from "@/lib/server/auth";
import { db } from "@/lib/server/db";
import { EnquiryInbox, type InboxEnquiry } from "./EnquiryInbox";

export const metadata = { title: "Enquiries" };

export default async function EnquiriesPage({ searchParams }: { searchParams: Promise<{ status?: string; open?: string }> }) {
  await requireUser("enquiry.manage");
  const { status, open } = await searchParams;
  const rows = await db.enquiry.findMany({
    where: { deletedAt: null },
    orderBy: { createdAt: "desc" },
    take: 2000,
    include: {
      property: { select: { id: true, name: true, slug: true } },
      destination: { select: { name: true } },
      calendarBlock: { select: { id: true } },
      notes: { orderBy: { createdAt: "asc" }, include: { author: { select: { name: true } } } },
    },
  });

  const ids = rows.map((e) => e.id);
  const [invites, reviews, team] = await Promise.all([
    db.reviewInvite.findMany({ where: { enquiryId: { in: ids } }, select: { enquiryId: true } }),
    db.review.findMany({ where: { enquiryId: { in: ids } }, select: { enquiryId: true, rating: true } }),
    db.user.findMany({ where: { isActive: true, role: { in: ["OWNER", "MANAGER"] } }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);
  const invited = new Set(invites.map((i) => i.enquiryId));
  const reviewed = new Map(reviews.map((r) => [r.enquiryId, r.rating]));

  const iso = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);
  const enquiries: InboxEnquiry[] = rows.map((e) => ({
    id: e.id,
    refCode: e.refCode,
    status: e.status,
    source: e.source,
    name: e.name,
    phone: e.phone,
    email: e.email,
    checkIn: iso(e.checkIn),
    checkOut: iso(e.checkOut),
    guests: e.guests,
    message: e.message,
    property: e.property ? { id: e.property.id, name: e.property.name, slug: e.property.slug } : null,
    review: reviewed.has(e.id) ? { rating: reviewed.get(e.id)! } : invited.has(e.id) ? "invited" : null,
    destination: e.destination?.name ?? null,
    pageUrl: e.pageUrl,
    utm: [e.utmSource, e.utmMedium, e.utmCampaign].filter(Boolean).join(" / ") || null,
    createdAt: e.createdAt.toISOString(),
    held: Boolean(e.calendarBlock),
    assignedToId: e.assignedToId,
    notes: e.notes.map((n) => ({ id: n.id, body: n.body, author: n.author.name, createdAt: n.createdAt.toISOString() })),
  }));

  const known = (["NEW", "CONTACTED", "CONVERTED", "CLOSED_LOST"] as const).find((s) => s === status);
  return <EnquiryInbox enquiries={enquiries} team={team} initialStatus={known ?? "ALL"} initialOpen={open ?? null} />;
}
