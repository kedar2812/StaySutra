"use server";

import { readFile } from "node:fs/promises";
import { z } from "zod";
import { authorize, logActivity } from "@/lib/server/auth";
import { db } from "@/lib/server/db";
import { publishSite, run, UserError } from "@/lib/server/action";
import { addPhoto, UnreadablePhoto } from "@/lib/server/photos";
import { removeSubmissionFiles, submissionFile } from "@/lib/server/submissions";

/** Someone is on it. PENDING → UNDER_REVIEW → APPROVED | REJECTED, and a declined one can be reopened. */
export async function startReview(id: string) {
  return run(async () => {
    const user = await authorize("submission.manage");
    await db.ownerSubmission.updateMany({ where: { id, status: { in: ["PENDING", "REJECTED"] } }, data: { status: "UNDER_REVIEW", reviewedById: user.id } });
  });
}

export async function saveReviewNote(id: string, note: string) {
  return run(async () => {
    await authorize("submission.manage");
    const reviewNote = z.string().trim().max(2000, "Keep it under 2000 characters").parse(note);
    await db.ownerSubmission.update({ where: { id }, data: { reviewNote: reviewNote || null } });
  });
}

export async function declineSubmission(id: string) {
  return run(async () => {
    const user = await authorize("submission.manage");
    const { count } = await db.ownerSubmission.updateMany({ where: { id, status: { in: ["PENDING", "UNDER_REVIEW"] } }, data: { status: "REJECTED", reviewedById: user.id, reviewedAt: new Date() } });
    if (!count) throw new UserError("That one has already been decided. Refresh to see how.");
    const s = await db.ownerSubmission.findUniqueOrThrow({ where: { id }, select: { propertyName: true } });
    await logActivity(user, "submission.decline", "OwnerSubmission", id, `${user.name} declined ${s.propertyName}`);
  });
}

/**
 * Turns what the owner sent into a draft property: their name, place, size,
 * amenities and photos, in their order. Nothing reaches the website until the
 * draft is finished and published from its own page. DPR §10.5
 */
export async function approveSubmission(id: string) {
  return run(async () => {
    const user = await authorize("submission.manage");
    const s = await db.ownerSubmission.findUniqueOrThrow({ where: { id }, include: { assets: { where: { kind: "PHOTO" }, orderBy: { sortOrder: "asc" } } } });
    if (s.convertedPropertyId) return { propertyId: s.convertedPropertyId, lost: 0 };

    // Claimed first, so a double click or a second person cannot make two drafts.
    const claimed = await db.ownerSubmission.updateMany({
      where: { id, status: { in: ["PENDING", "UNDER_REVIEW"] } },
      data: { status: "APPROVED", reviewedById: user.id, reviewedAt: new Date() },
    });
    if (!claimed.count) throw new UserError("Someone has just approved or declined this one. Refresh to see it.");

    try {
      const [categories, destinations, amenities, facilities] = await Promise.all([
        db.category.findMany({ orderBy: { sortOrder: "asc" } }),
        db.destination.findMany({ where: { deletedAt: null }, orderBy: { sortOrder: "asc" } }),
        db.amenity.findMany({ where: { slug: { in: s.amenityKeys } }, select: { id: true } }),
        db.facility.findMany({ where: { slug: { in: s.facilityKeys } }, select: { id: true } }),
      ]);
      const category = categories.find((c) => c.slug === s.propertyType) ?? categories[0];
      const place = `${s.locality ?? ""} ${s.city}`.toLowerCase();
      const destination = destinations.find((d) => place.includes(d.name.toLowerCase())) ?? destinations.find((d) => d.state === s.state) ?? destinations[0];
      if (!category || !destination) throw new UserError("Add a destination and a property type first.");

      const mediaIds: string[] = [];
      let lost = 0;
      for (const a of s.assets) {
        const path = submissionFile(a.storageKey);
        try {
          if (!path) throw new UnreadablePhoto("bad key");
          const media = await addPhoto(await readFile(path), { name: a.originalName, folder: "Properties", userId: user.id });
          await db.submissionAsset.update({ where: { id: a.id }, data: { mediaId: media.id } });
          mediaIds.push(media.id);
        } catch (error) {
          lost++;
          console.error("[submission] a photo could not be used", { id: a.id, error: String(error).slice(0, 200) });
        }
      }

      const p = await db.property.create({
        data: {
          name: s.propertyName.slice(0, 80),
          slug: await freeSlug(s.propertyName),
          description: "",
          categoryId: category.id,
          destinationId: destination.id,
          city: s.city,
          state: s.state,
          locality: s.locality,
          maxGuests: s.maxGuests ?? 2,
          bedrooms: s.bedrooms ?? 1,
          bathrooms: s.bathrooms ?? 1,
          startingPrice: s.expectedPrice,
          isRiderFriendly: facilities.length > 0 || s.hasBikeParking,
          houseRules: [],
          amenities: { create: amenities.map((a, sortOrder) => ({ amenityId: a.id, sortOrder })) },
          facilities: { create: facilities.map((f, sortOrder) => ({ facilityId: f.id, sortOrder })) },
          images: { create: mediaIds.map((mediaId, sortOrder) => ({ mediaId, alt: "", sortOrder, isCover: sortOrder === 0 })) },
        },
      });
      await db.ownerSubmission.update({ where: { id }, data: { convertedPropertyId: p.id } });
      await logActivity(user, "submission.approve", "OwnerSubmission", id, `${user.name} approved ${s.propertyName} and started its page`);
      publishSite();
      return { propertyId: p.id, lost };
    } catch (error) {
      await db.ownerSubmission.update({ where: { id }, data: { status: s.status, reviewedAt: s.reviewedAt } }).catch(() => {});
      throw error;
    }
  });
}

/** Removes a declined owner's details, photos and papers for good. */
export async function deleteSubmission(id: string) {
  return run(async () => {
    const user = await authorize("submission.manage");
    const s = await db.ownerSubmission.findUniqueOrThrow({ where: { id }, select: { status: true, refCode: true } });
    if (s.status !== "REJECTED") throw new UserError("Only a declined request can be deleted. Decline it first.");
    await db.ownerSubmission.delete({ where: { id } });
    await removeSubmissionFiles(s.refCode);
    await logActivity(user, "submission.delete", "OwnerSubmission", id, `${user.name} deleted request ${s.refCode} and its files`);
  });
}

async function freeSlug(name: string) {
  const base = name.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 70) || "property";
  return (await db.property.findUnique({ where: { slug: base }, select: { id: true } })) ? `${base}-${Date.now().toString(36).slice(-4)}` : base;
}
