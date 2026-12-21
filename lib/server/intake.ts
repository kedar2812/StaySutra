import { appendFile, readFile, rename, rm } from "node:fs/promises";
import type { EnquirySource, Prisma } from "@prisma/client";
import type { OwnerSubmission } from "@/lib/validation";
import { db } from "./db";
import { ENQUIRY_LOG } from "./enquiry-log";
import { withRefCode } from "./ref";

export interface StoredFile {
  kind: "PHOTO" | "DOCUMENT";
  key: string;
  originalName: string;
  mimeType: string;
  bytes: number;
}

/** A form as the database holds it. `refCode` is left to the caller. */
export function submissionRow(o: OwnerSubmission, from: { ip?: string | null; userAgent?: string | null }) {
  return {
    ownerName: o.ownerName,
    ownerPhone: o.ownerPhone,
    ownerEmail: o.ownerEmail,
    propertyName: o.propertyName,
    propertyType: o.propertyType,
    city: o.city,
    state: o.state,
    locality: o.locality || null,
    maxGuests: o.maxGuests,
    bedrooms: o.bedrooms,
    bathrooms: o.bathrooms,
    amenityKeys: o.amenityKeys,
    facilityKeys: o.facilityKeys,
    hasBikeParking: o.hasBikeParking,
    parkingCapacity: o.parkingCapacity ?? null,
    expectedPrice: o.expectedPrice || null,
    notes: o.notes || null,
    consentAt: new Date(),
    ipAddress: from.ip ?? null,
    userAgent: from.userAgent?.slice(0, 300) ?? null,
  } satisfies Omit<Prisma.OwnerSubmissionUncheckedCreateInput, "refCode">;
}

export const assetRows = (files: StoredFile[]) =>
  files.map((f, sortOrder) => ({ kind: f.kind, storageKey: f.key, originalName: f.originalName.slice(0, 200), mimeType: f.mimeType, sizeBytes: f.bytes, sortOrder }));

const TYPES: Record<string, string> = { jpg: "image/jpeg", png: "image/png", webp: "image/webp", pdf: "application/pdf" };

/**
 * Brings in whatever was written to the log while the database could not be
 * reached. Runs when the server starts. The file is moved aside first, so
 * nothing arriving meanwhile is lost, and any line that still will not save
 * goes back for the next start.
 */
export async function replayIntakeLog(): Promise<number> {
  const aside = ENQUIRY_LOG.replace(/\.jsonl$/, `.replayed-${Date.now()}.jsonl`);
  try {
    await rename(ENQUIRY_LOG, aside);
  } catch {
    return 0; // Nothing was logged.
  }
  let saved = 0;
  for (const line of (await readFile(aside, "utf8")).split("\n").filter(Boolean)) {
    try {
      await replay(JSON.parse(line));
      saved++;
    } catch (error) {
      console.error("[intake] a logged form could not be saved", error);
      await appendFile(ENQUIRY_LOG, `${line}\n`, "utf8");
    }
  }
  await rm(aside, { force: true });
  if (saved) console.info(`[intake] saved ${saved} logged forms`);
  return saved;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function replay(r: Record<string, any>) {
  const createdAt = new Date(r.at ?? Date.now());
  if (r.type === "OWNER_SUBMISSION") {
    if (await db.ownerSubmission.findUnique({ where: { refCode: r.refCode } })) return;
    const files: StoredFile[] = (r.assets ?? []).map((a: StoredFile) => ({ ...a, mimeType: a.mimeType ?? TYPES[a.key.split(".").pop()!] ?? "application/octet-stream" }));
    await db.ownerSubmission.create({
      data: { ...submissionRow(r as unknown as OwnerSubmission, r), refCode: r.refCode, createdAt, consentAt: createdAt, assets: { create: assetRows(files) } },
    });
    return;
  }
  const date = (v: unknown) => (typeof v === "string" && v ? new Date(`${v}T00:00:00Z`) : null);
  const property = r.propertySlug ? await db.property.findUnique({ where: { slug: r.propertySlug }, select: { id: true, destinationId: true } }) : null;
  const destination = !property && r.destinationSlug ? await db.destination.findUnique({ where: { slug: r.destinationSlug }, select: { id: true } }) : null;
  const data = {
    source: r.source as EnquirySource,
    propertyId: property?.id ?? null,
    destinationId: property?.destinationId ?? destination?.id ?? null,
    name: r.name,
    phone: r.phone,
    email: r.email ?? null,
    checkIn: date(r.checkIn),
    checkOut: date(r.checkOut),
    guests: r.guests ?? null,
    message: r.message ?? null,
    pageUrl: r.pageUrl?.slice(0, 500) ?? null,
    userAgent: r.userAgent?.slice(0, 300) ?? null,
    ipAddress: r.ip ?? null,
    createdAt,
  };
  const twin = await db.enquiry.findUnique({ where: { refCode: r.refCode }, select: { phone: true } });
  if (!twin) await db.enquiry.create({ data: { ...data, refCode: r.refCode } });
  // The number went to someone else: this guest gets a new one, and the note says which they were given.
  else if (twin.phone !== r.phone) await withRefCode("SS", (refCode) => db.enquiry.create({ data: { ...data, refCode, message: `${r.message ?? ""}\n\n(Given the reference ${r.refCode})`.trim() } }));
}
