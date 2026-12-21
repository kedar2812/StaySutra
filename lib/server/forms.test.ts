import { test } from "node:test";
import assert from "node:assert/strict";
import { Prisma } from "@prisma/client";
import { parseProse, toPlainText } from "../prose";
import { enquirySchema } from "../validation";
import { cleanPhone, waDigits } from "../phone";
import { withRefCode } from "./ref";
import { submissionFile } from "./submissions";

const taken = (target: string) => new Prisma.PrismaClientKnownRequestError("taken", { code: "P2002", clientVersion: "x", meta: { target: [target] } });

test("an enquiry whose number is taken gets another, never an error", async () => {
  let asked = 0;
  const { code, row } = await withRefCode("SS", async (c) => {
    if (++asked < 5) throw taken("refCode");
    return `saved ${c}`;
  });
  assert.equal(asked, 5);
  assert.equal(row, `saved ${code}`);
  await assert.rejects(withRefCode("SS", async () => Promise.reject(taken("email"))), "other clashes are not hidden");
  await assert.rejects(withRefCode("SS", async () => Promise.reject(new Error("database down"))), /down/);
});

test("nothing written under a heading or a photo is lost", () => {
  const kinds = (s: string) => parseProse(s).map((b) => b.kind);
  assert.deepEqual(kinds("## Road\nThe ghat is steep."), ["h2", "p"]);
  assert.match(toPlainText(parseProse("## Road\nThe ghat is steep.")), /steep/);
  assert.deepEqual(kinds('Before\n![Pool](/library/2026/12/a.jpg#1600x1067 "At dusk")\nAfter'), ["p", "image", "p"]);
  assert.deepEqual(parseProse('![Pool](/library/a.jpg#1600x1067 "At dusk")')[0], { kind: "image", alt: "Pool", src: "/library/a.jpg", width: 1600, height: 1067, caption: "At dusk" });
  assert.deepEqual(kinds("- one\n- two\n\n> said\n\n---"), ["ul", "quote", "rule"]);
  assert.deepEqual(kinds("![x](https://evil.test/a.jpg#10x10)"), ["p"], "only photos from the library");
});

test("an owner's file is only ever read from the submissions folder", () => {
  assert.ok(submissionFile(`submissions/SP-1226-0042/documents/${"a".repeat(32)}.pdf`));
  for (const k of ["media/2026/a.jpg", "submissions/SP-1226-0042/documents/../../../private/x", "private/backups/x.zip", "submissions/x/photos/a.jpg", ""]) assert.equal(submissionFile(k), null, k);
});

test("phone numbers are taken the way people type them", () => {
  for (const p of ["9876543210", "98765 43210", "+91 98765-43210", "+919876543210", "09876543210", "(98765) 43210", "0091 98765 43210"]) assert.equal(cleanPhone(p), "9876543210", p);
  assert.equal(cleanPhone("+44 7700 900123"), "+447700900123");
  for (const p of ["12345", "5876543210", "98765432101", "+91 12345 67890", "hello", ""]) assert.equal(cleanPhone(p), null, p);
  assert.equal(waDigits("9876543210"), "919876543210");
  assert.equal(waDigits("+447700900123"), "447700900123");
  assert.equal(enquirySchema.parse({ name: "Asha", phone: " 98765 43210 ", source: "GENERAL" }).phone, "9876543210");
});

test("a YouTube link on its own line is a video, and marks never reach plain text", () => {
  for (const u of ["https://www.youtube.com/watch?v=dQw4w9WgXcQ", "https://youtu.be/dQw4w9WgXcQ?t=10", "https://www.youtube.com/watch?t=1&v=dQw4w9WgXcQ&x=2", "https://m.youtube.com/shorts/dQw4w9WgXcQ"]) assert.deepEqual(parseProse(u), [{ kind: "youtube", id: "dQw4w9WgXcQ" }], u);
  for (const u of ["https://evil.test/watch?v=dQw4w9WgXcQ", "https://youtube.com.evil.test/watch?v=dQw4w9WgXcQ", "See https://youtu.be/dQw4w9WgXcQ"]) assert.equal(parseProse(u)[0]!.kind, "p", u);
  assert.equal(toPlainText(parseProse("A **big** pool, *warm*, see [the map](https://x.in).")), "A big pool, warm, see the map.");
});
