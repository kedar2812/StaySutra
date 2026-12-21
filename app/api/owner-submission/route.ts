import { after, NextResponse } from "next/server";
import { mkdir, rm, statfs, writeFile } from "node:fs/promises";
import { randomBytes } from "node:crypto";
import { extname, join } from "node:path";
import { ownerSubmissionSchema, refCode } from "@/lib/validation";
import { appendEnquiry } from "@/lib/server/enquiry-log";
import { clientIp, rateLimit } from "@/lib/server/rate-limit";
import { db, hasDatabase } from "@/lib/server/db";
import { assetRows, submissionRow, type StoredFile } from "@/lib/server/intake";
import { notifyTeam, thankOwner } from "@/lib/server/notify";
import { withRefCode } from "@/lib/server/ref";
import { env, inr } from "@/lib/utils";

export const runtime = "nodejs";
export const maxDuration = 60;

const PHOTO_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const DOC_TYPES = new Set(["application/pdf", "image/jpeg", "image/png"]);
const MAX_PHOTO_BYTES = 10 * 1024 * 1024;
const MAX_DOC_BYTES = 20 * 1024 * 1024;
const MAX_PHOTOS = 12;
const MAX_DOCS = 5;
const MIN_FREE_BYTES = 8 * 1024 ** 3;

/**
 * Owner submission intake.
 *
 * Files land under UPLOAD_DIR/submissions with randomised names, outside the
 * web root and outside what /library serves, so no document is ever reachable
 * by a public address. The dashboard's Owner requests screen reads them through
 * a signed-in route. If the database is down the form goes to the log instead
 * and is saved when the server next starts. DPR §7.8, §10.5, §11
 */
export async function POST(request: Request) {
  const ip = clientIp(request.headers);
  if (!rateLimit(`owner:${ip}`, 5, 60 * 60 * 1000)) {
    return NextResponse.json({ error: "rate_limited" }, { status: 429 });
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }

  const raw = form.get("submission");
  if (typeof raw !== "string") {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }

  const parsed = ownerSubmissionSchema.safeParse(parsedJson);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "invalid", issues: parsed.error.flatten().fieldErrors },
      { status: 422 },
    );
  }

  const photos = form.getAll("photos").filter((f): f is File => f instanceof File);
  const documents = form.getAll("documents").filter((f): f is File => f instanceof File);

  if (photos.length === 0) {
    return NextResponse.json({ error: "photo_required" }, { status: 422 });
  }
  if (photos.length > MAX_PHOTOS || documents.length > MAX_DOCS) {
    return NextResponse.json({ error: "too_many_files" }, { status: 422 });
  }

  // The declared type is checked against a whitelist, then against the file's
  // own first bytes. Extensions are never trusted, and the stored name never
  // comes from the user.
  for (const f of photos) {
    if (!PHOTO_TYPES.has(f.type) || f.size > MAX_PHOTO_BYTES) {
      return NextResponse.json({ error: "bad_photo" }, { status: 422 });
    }
  }
  for (const f of documents) {
    if (!DOC_TYPES.has(f.type) || f.size > MAX_DOC_BYTES) {
      return NextResponse.json({ error: "bad_document" }, { status: 422 });
    }
  }

  for (const f of [...photos, ...documents]) {
    if (!(await matchesType(f))) return NextResponse.json({ error: "bad_file" }, { status: 422 });
  }

  const from = { ip, userAgent: request.headers.get("user-agent") };
  const uploadDir = env(process.env.UPLOAD_DIR, join(process.cwd(), ".data", "uploads"));

  const stored: StoredFile[] = [];
  let code = refCode("SP");
  let id: string | null = null;

  try {
    // Strangers must not be able to fill the disk the database lives on.
    await mkdir(uploadDir, { recursive: true });
    const disk = await statfs(uploadDir);
    if (disk.bavail * disk.bsize < MIN_FREE_BYTES) throw new Error("disk nearly full, refusing uploads");

    // The row comes first, so the reference is known to be free.
    if (hasDatabase()) {
      try {
        const made = await withRefCode("SP", (ref) => db.ownerSubmission.create({ data: { ...submissionRow(parsed.data, from), refCode: ref }, select: { id: true } }));
        code = made.code;
        id = made.row.id;
      } catch (error) {
        console.error("[owner-submission] database write failed, falling back to the log", error);
      }
    }

    for (const [kind, list] of [
      ["photos", photos],
      ["documents", documents],
    ] as const) {
      const dir = join(uploadDir, "submissions", code, kind);
      await mkdir(dir, { recursive: true });

      for (const file of list) {
        const key = `${randomBytes(16).toString("hex")}${safeExt(file.name, file.type)}`;
        await writeFile(join(dir, key), Buffer.from(await file.arrayBuffer()));
        stored.push({
          kind: kind === "photos" ? "PHOTO" : "DOCUMENT",
          key: `submissions/${code}/${kind}/${key}`,
          originalName: file.name,
          mimeType: file.type,
          bytes: file.size,
        });
      }
    }

    if (id) await db.submissionAsset.createMany({ data: assetRows(stored).map((a) => ({ ...a, submissionId: id! })) });
    else await appendEnquiry({ type: "OWNER_SUBMISSION", refCode: code, ...parsed.data, assets: stored, ...from });
  } catch (error) {
    console.error("[owner-submission] persist failed", { refCode: code, error });
    // The owner is told it failed and will send it again: leave nothing half-saved.
    if (id) await db.ownerSubmission.delete({ where: { id } }).catch(() => {});
    await rm(join(uploadDir, "submissions", code), { recursive: true, force: true }).catch(() => {});
    return NextResponse.json({ error: "server_error" }, { status: 500 });
  }

  const o = parsed.data;
  after(() =>
    notifyTeam({
      subject: `Property to list ${code}: ${o.propertyName}, ${o.city}`,
      rows: [
        ["Owner", o.ownerName],
        ["Mobile", o.ownerPhone],
        ["Email", o.ownerEmail],
        ["Property", o.propertyName],
        ["Type", o.propertyType],
        ["Where", [o.locality, o.city, o.state].filter(Boolean).join(", ")],
        ["Sleeps", o.maxGuests],
        ["Bedrooms", o.bedrooms],
        ["Bathrooms", o.bathrooms],
        ["Expected price", o.expectedPrice ? inr(o.expectedPrice) : null],
        ["Files", `${photos.length} photos, ${documents.length} documents`],
        ["Reference", code],
      ],
      message: o.notes,
      guest: { name: o.ownerName, phone: o.ownerPhone, email: o.ownerEmail },
      refCode: code,
      path: id ? `/dashboard/submissions?open=${id}` : "/dashboard/submissions",
    }),
  );
  after(() => thankOwner({ name: o.ownerName, email: o.ownerEmail, property: o.propertyName, refCode: code }));

  return NextResponse.json({ refCode: code });
}

/** Whether a file really is what it says it is, from its signature. */
async function matchesType(file: File): Promise<boolean> {
  const b = Buffer.from(await file.slice(0, 12).arrayBuffer());
  switch (file.type) {
    case "image/jpeg":
      return b.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]));
    case "image/png":
      return b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    case "image/webp":
      return b.toString("latin1", 0, 4) === "RIFF" && b.toString("latin1", 8, 12) === "WEBP";
    case "application/pdf":
      return b.toString("latin1", 0, 5) === "%PDF-";
    default:
      return false;
  }
}

/** Extension derived from the sniffed type, not from the uploaded filename. */
function safeExt(name: string, mime: string): string {
  const byMime: Record<string, string> = {
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
    "application/pdf": ".pdf",
  };
  return byMime[mime] ?? (/^\.[a-z0-9]{1,5}$/i.test(extname(name)) ? extname(name).toLowerCase() : "");
}
