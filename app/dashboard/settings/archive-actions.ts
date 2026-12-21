"use server";

import { authorize, can, logActivity } from "@/lib/server/auth";
import { db } from "@/lib/server/db";
import { publishCalendar, run, UserError } from "@/lib/server/action";

export interface Archived {
  kind: "property" | "enquiry" | "story" | "destination";
  id: string;
  title: string;
  detail: string;
  at: string;
}

/** Everything taken away but still kept, newest first, as far as this person may see. */
export async function listArchive(): Promise<Archived[]> {
  const me = await authorize();
  const gone = { deletedAt: { not: null } };
  const [properties, enquiries, stories, destinations] = await Promise.all([
    can(me.role, "property.delete") ? db.property.findMany({ where: gone, select: { id: true, name: true, city: true, deletedAt: true } }) : [],
    can(me.role, "enquiry.manage") ? db.enquiry.findMany({ where: gone, select: { id: true, name: true, refCode: true, deletedAt: true }, orderBy: { deletedAt: "desc" }, take: 500 }) : [],
    can(me.role, "story.edit") ? db.story.findMany({ where: gone, select: { id: true, title: true, authorName: true, deletedAt: true } }) : [],
    can(me.role, "taxonomy.edit") ? db.destination.findMany({ where: gone, select: { id: true, name: true, state: true, deletedAt: true } }) : [],
  ]);
  const at = (d: Date | null) => d!.toISOString();
  return [
    ...properties.map((p) => ({ kind: "property" as const, id: p.id, title: p.name, detail: p.city, at: at(p.deletedAt) })),
    ...enquiries.map((e) => ({ kind: "enquiry" as const, id: e.id, title: e.name, detail: e.refCode, at: at(e.deletedAt) })),
    ...stories.map((s) => ({ kind: "story" as const, id: s.id, title: s.title, detail: s.authorName, at: at(s.deletedAt) })),
    ...destinations.map((d) => ({ kind: "destination" as const, id: d.id, title: d.name, detail: d.state, at: at(d.deletedAt) })),
  ].sort((a, b) => b.at.localeCompare(a.at));
}

/** Erases a guest's details for good, for when someone asks to be forgotten. Only an archived enquiry can be. */
export async function eraseEnquiry(id: string) {
  return run(async () => {
    const user = await authorize("enquiry.manage");
    const e = await db.enquiry.findUniqueOrThrow({ where: { id }, select: { deletedAt: true, refCode: true, calendarBlock: { select: { id: true } } } });
    if (!e.deletedAt) throw new UserError("Archive it first.");
    await db.$transaction([
      // Booked nights stay booked; only who they were for is forgotten.
      db.calendarBlock.updateMany({ where: { enquiryId: id }, data: { enquiryId: null, source: "MANUAL", note: "Guest’s details erased" } }),
      db.reviewInvite.deleteMany({ where: { enquiryId: id } }),
      db.review.updateMany({ where: { enquiryId: id }, data: { enquiryId: null } }),
      db.activityLog.deleteMany({ where: { entity: "Enquiry", entityId: id } }),
      db.enquiry.delete({ where: { id } }),
    ]);
    if (e.calendarBlock) publishCalendar();
    await logActivity(user, "enquiry.erase", "Enquiry", e.refCode, `${user.name} erased enquiry ${e.refCode}`);
  });
}
