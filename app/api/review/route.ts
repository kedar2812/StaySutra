import { NextResponse } from "next/server";
import { z } from "zod";
import { hasDatabase } from "@/lib/server/db";
import { clientIp, rateLimit } from "@/lib/server/rate-limit";
import { submitInvitedReview } from "@/lib/server/reviews";

export const runtime = "nodejs";

const schema = z.object({
  token: z.string().min(20).max(64),
  rating: z.number().int().min(1).max(5),
  title: z.string().trim().max(80).default(""),
  body: z.string().trim().min(30, "A few more words — at least a sentence or two.").max(2000),
  authorName: z.string().trim().min(2, "Your name, as you’d like it shown.").max(60),
  city: z.string().trim().max(60).default(""),
  ridingWith: z.string().trim().max(60).default(""),
  stayedOn: z
    .string()
    .regex(/^\d{4}-\d{2}$/)
    .nullable()
    .default(null),
});

/**
 * A guest's review, from their private link (app/(site)/review/[token]).
 * Stored unpublished; the team publishes it from Dashboard → Reviews.
 */
export async function POST(request: Request) {
  if (!hasDatabase()) return NextResponse.json({ error: "unavailable" }, { status: 503 });
  if (!rateLimit(`review:${clientIp(request.headers)}`, 10, 60 * 60 * 1000)) {
    return NextResponse.json({ error: "Too many attempts. Try again in a little while." }, { status: 429 });
  }
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    const fields: Record<string, string> = {};
    for (const i of parsed.error.issues) fields[i.path.join(".")] ??= i.message;
    return NextResponse.json({ error: "Some answers need another look.", fields }, { status: 422 });
  }
  const { token, ...review } = parsed.data;
  const res = await submitInvitedReview(token, review);
  if (!res.ok) {
    const error = res.reason === "used" ? "This link has already been used — thank you, your review is with us." : res.reason === "expired" ? "This link has expired. Ask us for a new one on WhatsApp." : "This link doesn’t work. Ask us for a new one on WhatsApp.";
    return NextResponse.json({ error }, { status: 410 });
  }
  return NextResponse.json({ ok: true });
}
