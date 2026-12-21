import { requireUser } from "@/lib/server/auth";
import { db } from "@/lib/server/db";
import { SubmissionBoard, type Submission } from "./SubmissionBoard";

export const metadata = { title: "Owner requests" };

export default async function SubmissionsPage({ searchParams }: { searchParams: Promise<{ open?: string }> }) {
  await requireUser("submission.manage");
  const { open } = await searchParams;
  const [rows, categories, amenities, facilities] = await Promise.all([
    db.ownerSubmission.findMany({
      orderBy: { createdAt: "desc" },
      take: 500,
      include: { assets: { orderBy: { sortOrder: "asc" } }, reviewedBy: { select: { name: true } }, convertedProperty: { select: { id: true, deletedAt: true } } },
    }),
    db.category.findMany({ select: { slug: true, name: true } }),
    db.amenity.findMany({ select: { slug: true, name: true } }),
    db.facility.findMany({ select: { slug: true, name: true } }),
  ]);
  const names = (list: { slug: string; name: string }[], keys: string[]) => keys.map((k) => list.find((x) => x.slug === k)?.name ?? k);
  const submissions: Submission[] = rows.map((s) => ({
    id: s.id,
    refCode: s.refCode,
    status: s.status,
    ownerName: s.ownerName,
    ownerPhone: s.ownerPhone,
    ownerEmail: s.ownerEmail,
    propertyName: s.propertyName,
    type: names(categories, [s.propertyType])[0]!,
    place: [s.locality, s.city, s.state].filter(Boolean).join(", "),
    maxGuests: s.maxGuests,
    bedrooms: s.bedrooms,
    bathrooms: s.bathrooms,
    amenities: names(amenities, s.amenityKeys),
    facilities: names(facilities, s.facilityKeys),
    bikes: s.hasBikeParking ? (s.parkingCapacity ? `Yes, about ${s.parkingCapacity}` : "Yes") : "No",
    price: s.expectedPrice,
    notes: s.notes,
    reviewNote: s.reviewNote ?? "",
    decidedBy: s.reviewedAt ? (s.reviewedBy?.name ?? null) : null,
    propertyId: s.convertedProperty && !s.convertedProperty.deletedAt ? s.convertedProperty.id : null,
    createdAt: s.createdAt.toISOString(),
    photos: s.assets.filter((a) => a.kind === "PHOTO").map((a) => ({ id: a.id, name: a.originalName })),
    documents: s.assets.filter((a) => a.kind === "DOCUMENT").map((a) => ({ id: a.id, name: a.originalName, bytes: a.sizeBytes })),
  }));
  return <SubmissionBoard submissions={submissions} initialOpen={open ?? null} />;
}
