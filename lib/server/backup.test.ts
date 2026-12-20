import { test } from "node:test";
import assert from "node:assert/strict";
import { Prisma } from "@prisma/client";
import { cleanLinks, inLocalNames, NOT_BACKED_UP, sameRecord, TABLES } from "./backup/tables";
import { backupPath, importPath } from "./backup/store";
import { byteRange } from "./range";

test("every kind of record is either in backups or left out on purpose", () => {
  const covered = new Set([...TABLES.flatMap((t) => [t.model, ...(t.children ?? []).map((c) => c.model)]), ...Object.keys(NOT_BACKED_UP)]);
  const missed = Prisma.dmmf.datamodel.models.map((m) => m.name).filter((m) => !covered.has(m));
  assert.deepEqual(missed, [], "Add these to lib/server/backup/tables.ts");
  for (const secret of ["User", "Session", "UserToken"]) assert.ok(secret in NOT_BACKED_UP);
});

test("a record that points at something comes after it", () => {
  const seen = new Set(["user"]);
  for (const t of TABLES) {
    for (const target of [...Object.values(t.refs ?? {}), ...(t.children ?? []).flatMap((c) => Object.values(c.refs ?? {}))]) assert.ok(seen.has(target), `${t.name} → ${target}`);
    seen.add(t.name);
  }
});

test("links in a backup can only go to pages and websites", () => {
  assert.deepEqual(cleanLinks({ href: "javascript:alert(1)", url: "//evil.test", listingUrl: "https://airbnb.com/x", nested: [{ href: "/stays" }], note: "javascript: is a language" }), {
    href: "",
    url: "",
    listingUrl: "https://airbnb.com/x",
    nested: [{ href: "/stays" }],
    note: "javascript: is a language",
  });
});

test("only real edits count as a difference", () => {
  const enquiry = TABLES.find((t) => t.name === "enquiry")!;
  const here = { id: "1", refCode: "A", status: "NEW", propertyId: "new-name", assignedToId: "a@x", updatedAt: "2", newField: null, notes: [{ body: "hi", authorId: "a@x" }] };
  const backup = { id: "9", refCode: "A", status: "NEW", propertyId: "old-name", assignedToId: null, updatedAt: "1", notes: [{ authorId: "b@x", body: "hi" }] };
  const ids = new Map([["property", new Map([["old-name", "p1"]])]]);
  const names = new Map([["property", new Map([["p1", "new-name"]])]]);
  assert.ok(sameRecord(enquiry, inLocalNames(enquiry, backup, ids, names), here));
  assert.ok(!sameRecord(enquiry, { ...backup, status: "CONTACTED", propertyId: "new-name" }, here));
});

test("backup names cannot reach other files", () => {
  for (const n of ["../.env", "staysutra-backup-2026-12-20-101010.zip/../../x", "staysutra-backup-2026-12-20-101010.zip.partial", ""]) assert.throws(() => backupPath(n));
  for (const id of ["../../x", "short", "UPPERCASE0123456789"]) assert.throws(() => importPath(id));
  assert.ok(backupPath("staysutra-backup-2026-12-20-101010-2.zip"));
});

test("a video is sent in the parts a player asks for", () => {
  assert.equal(byteRange(null, 100), null);
  assert.deepEqual(byteRange("bytes=0-", 100), { start: 0, end: 99 });
  assert.deepEqual(byteRange("bytes=10-19", 100), { start: 10, end: 19 });
  assert.deepEqual(byteRange("bytes=90-500", 100), { start: 90, end: 99 });
  assert.deepEqual(byteRange("bytes=-5", 100), { start: 95, end: 99 });
  assert.equal(byteRange("bytes=100-", 100), "bad");
  assert.equal(byteRange("bytes=9-3", 100), "bad");
  for (const junk of ["bytes=-", "bytes=0-1,5-6", "items=0-1", "bytes=a-b"]) assert.equal(byteRange(junk, 100), null, junk);
});
