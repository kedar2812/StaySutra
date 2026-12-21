import type { Prisma } from "@prisma/client";
import { db, hasDatabase } from "./db";

export type Movable = "property" | "destination" | "story";

/**
 * Leaves a permanent redirect behind when a public address changes, so a link
 * someone saved, or Google indexed, keeps working. Older addresses are pointed
 * straight at the newest, and one that is in use again stops redirecting:
 * otherwise renaming back and forth would send a visitor in a circle.
 */
export async function leaveRedirect(tx: Prisma.TransactionClient, entity: Movable, from: string, to: string) {
  await tx.slugRedirect.deleteMany({ where: { entity, fromSlug: to } });
  await tx.slugRedirect.updateMany({ where: { entity, toSlug: from }, data: { toSlug: to } });
  await tx.slugRedirect.upsert({
    where: { entity_fromSlug: { entity, fromSlug: from } },
    create: { entity, fromSlug: from, toSlug: to },
    update: { toSlug: to },
  });
}

/** Where a page that no longer answers to this address went, if it moved. */
export async function movedTo(entity: Movable, slug: string): Promise<string | null> {
  if (!hasDatabase()) return null;
  const row = await db.slugRedirect.findUnique({ where: { entity_fromSlug: { entity, fromSlug: slug } } }).catch(() => null);
  return row && row.toSlug !== slug ? row.toSlug : null;
}
