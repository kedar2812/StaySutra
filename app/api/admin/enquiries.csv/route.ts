import { authorize, Forbidden } from "@/lib/server/auth";
import { db } from "@/lib/server/db";
import { EnquiryStatus } from "@prisma/client";

export const runtime = "nodejs";

/**
 * A guest can type "=HYPERLINK(…)" as their name, and a spreadsheet would run
 * it. A leading quote makes it text. Phone numbers keep their plus sign.
 */
function cell(v: unknown): string {
  const s = String(v);
  const risky = /^[=+\-@\t\r]/.test(s) && !/^[+-]?[\d\s()-]+$/.test(s);
  return `"${(risky ? `'${s}` : s).replace(/"/g, '""')}"`;
}

/** "2026-12-21 09:05", a form both Excel and Sheets read as a date. */
const IST = new Intl.DateTimeFormat("sv-SE", { dateStyle: "short", timeStyle: "short", timeZone: "Asia/Kolkata" });

/**
 * CSV of the current filter. UTF-8 with a BOM, CRLF line endings and every
 * field quoted, so it opens cleanly in Excel and Google Sheets with Indian
 * names and ₹ intact. Columns, in order: DPR §10.4.
 */
export async function GET(request: Request) {
  try {
    await authorize("enquiry.manage");
  } catch (e) {
    return new Response(e instanceof Forbidden ? e.message : "Unauthorised", { status: 401 });
  }
  const ask = new URL(request.url).searchParams;
  const status = Object.values(EnquiryStatus).find((s) => s === ask.get("status"));
  const stay = ask.get("stay");
  const since = new Date(ask.get("since") ?? NaN);
  const q = ask.get("q")?.trim().slice(0, 100);
  const has = { contains: q, mode: "insensitive" as const };
  const rows = await db.enquiry.findMany({
    where: {
      deletedAt: null,
      ...(status ? { status } : {}),
      ...(stay ? { propertyId: stay } : {}),
      ...(Number.isNaN(since.getTime()) ? {} : { createdAt: { gte: since } }),
      ...(q ? { OR: [{ name: has }, { phone: q && /^[+\d\s()-]{4,}$/.test(q) ? { contains: q.replace(/\D/g, "") } : has }, { email: has }, { refCode: has }, { property: { name: has } }] } : {}),
    },
    orderBy: { createdAt: "desc" },
    include: { property: { select: { name: true } }, destination: { select: { name: true } } },
  });
  const day = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : "");
  const header = ["Reference", "Received", "Status", "Source", "Name", "Phone", "Email", "Property", "Destination", "Check-in", "Check-out", "Guests", "Message", "UTM source", "UTM medium", "UTM campaign", "Page"];
  const lines = rows.map((e) => [
    e.refCode, IST.format(e.createdAt), e.status, e.source, e.name, e.phone, e.email ?? "", e.property?.name ?? "", e.destination?.name ?? "",
    day(e.checkIn), day(e.checkOut), e.guests ?? "", e.message ?? "", e.utmSource ?? "", e.utmMedium ?? "", e.utmCampaign ?? "", e.pageUrl ?? "",
  ]);
  const csv = [header, ...lines].map((r) => r.map(cell).join(",")).join("\r\n");
  return new Response(`\uFEFF${csv}\r\n`, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="staysutra-enquiries-${new Date().toISOString().slice(0, 10)}.csv"`,
    },
  });
}
