"use server";

import { z } from "zod";
import { authorize, logActivity } from "@/lib/server/auth";
import { db } from "@/lib/server/db";
import { publishSite, run, UserError } from "@/lib/server/action";
import { createInvite, INVITE_DAYS, recomputeRating } from "@/lib/server/reviews";
import { SITE_URL } from "@/lib/site";

async function afterChange(propertyId: string) {
  await recomputeRating(propertyId);
  publishSite();
}

export async function setReviewPublished(id: string, publish: boolean) {
  return run(async () => {
    const user = await authorize("enquiry.manage");
    const r = await db.review.update({ where: { id }, data: { isPublished: publish, rejectedAt: null }, include: { property: { select: { name: true } } } });
    await logActivity(user, publish ? "review.publish" : "review.unpublish", "Review", id, `${user.name} ${publish ? "published" : "unpublished"} ${r.authorName}’s review of ${r.property.name}`);
    await afterChange(r.propertyId);
  });
}

export async function setReviewFeatured(id: string, featured: boolean) {
  return run(async () => {
    await authorize("enquiry.manage");
    await db.review.update({ where: { id }, data: { isFeatured: featured } });
    publishSite();
  });
}

/** Declined reviews are kept, never deleted — and can be published later. */
export async function declineReview(id: string, undo = false) {
  return run(async () => {
    const user = await authorize("enquiry.manage");
    const r = await db.review.update({ where: { id }, data: undo ? { rejectedAt: null } : { rejectedAt: new Date(), isPublished: false, isFeatured: false } });
    if (!undo) await logActivity(user, "review.decline", "Review", id, `${user.name} declined ${r.authorName}’s review`);
    await afterChange(r.propertyId);
  });
}

export async function replyToReview(id: string, reply: string) {
  return run(async () => {
    const user = await authorize("enquiry.manage");
    const text = z.string().trim().max(800).parse(reply);
    const r = await db.review.update({ where: { id }, data: { reply: text || null, repliedAt: text ? new Date() : null } });
    await logActivity(user, "review.reply", "Review", id, `${user.name} replied to ${r.authorName}’s review`);
    publishSite();
  });
}

const manualSchema = z.object({
  propertyId: z.string().min(1, "Choose the stay"),
  authorName: z.string().trim().min(2, "The guest’s name").max(60),
  city: z.string().trim().max(60),
  rating: z.number().int().min(1).max(5),
  title: z.string().trim().max(80),
  body: z.string().trim().min(10, "The review itself").max(2000),
  source: z.enum(["AIRBNB", "GOOGLE", "BOOKING_COM", "WHATSAPP", "OTHER", "STAYSUTRA"]),
  stayedOn: z.string().regex(/^\d{4}-\d{2}$/).or(z.literal("")),
  publish: z.boolean(),
});

/** A review the guest left somewhere else (Airbnb, Google, a WhatsApp message), entered by the team. */
export async function addReview(input: z.input<typeof manualSchema>) {
  return run(async () => {
    const user = await authorize("enquiry.manage");
    const m = manualSchema.parse(input);
    const r = await db.review.create({
      data: {
        propertyId: m.propertyId,
        authorName: m.authorName,
        city: m.city || null,
        rating: m.rating,
        title: m.title || null,
        body: m.body,
        source: m.source,
        stayedOn: m.stayedOn ? new Date(`${m.stayedOn}-01T00:00:00Z`) : null,
        isPublished: m.publish,
        isVerified: false,
      },
    });
    await logActivity(user, "review.add", "Review", r.id, `${user.name} added ${m.authorName}’s review`);
    await afterChange(m.propertyId);
    return { id: r.id };
  });
}

const inviteSchema = z.object({
  propertyId: z.string().min(1, "Choose the stay"),
  guestName: z.string().trim().min(2, "The guest’s name").max(80),
  enquiryId: z.string().nullable().optional(),
});

/** A private review link for one guest, with a WhatsApp message ready to send. */
export async function makeReviewLink(input: z.input<typeof inviteSchema>) {
  return run(async () => {
    const user = await authorize("enquiry.manage");
    const i = inviteSchema.parse(input);
    const property = await db.property.findUnique({ where: { id: i.propertyId }, select: { name: true } });
    if (!property) throw new UserError("That stay no longer exists.");
    const token = await createInvite(i);
    const link = `${SITE_URL}/review/${token}`;
    await logActivity(user, "review.invite", "Review", i.enquiryId ?? i.propertyId, `${user.name} asked ${i.guestName} for a review of ${property.name}`);
    const first = i.guestName.split(" ")[0];
    return {
      link,
      message: `Hi ${first}, thank you for staying at ${property.name} with StaySutra. If you have two minutes, we’d love to hear how it went — your review helps the next guest decide: ${link}`,
      days: INVITE_DAYS,
    };
  });
}
