import { NextResponse } from "next/server";
import { getContent } from "@/lib/content";
import { WHATSAPP_NUMBER, waMeUrl } from "@/lib/site";
import { recordHit } from "@/lib/server/analytics";
import { clientIp, rateLimit } from "@/lib/server/rate-limit";

export const runtime = "nodejs";

/**
 * Every "message us" link on the site lands here and leaves for wa.me with the
 * number currently set in the dashboard. See lib/site.ts → whatsappLink.
 */
export async function GET(request: Request) {
  const text = new URL(request.url).searchParams.get("text")?.slice(0, 1500) ?? "";
  // Counted for Dashboard → Analytics, against the page the tap came from. Not awaited.
  // Only a person following the link counts: not the browser or the router fetching it in advance.
  const followed = (request.headers.get("sec-fetch-mode") ?? "navigate") === "navigate" && !/prefetch/.test(request.headers.get("sec-purpose") ?? "") && !request.headers.has("rsc");
  if (followed && rateLimit(`wa:${clientIp(request.headers)}`, 60, 60_000)) void recordHit(request.headers, { kind: "WHATSAPP", url: request.headers.get("referer") ?? "/" });
  const { site } = await getContent();
  const number = site.settings.whatsappNumber || WHATSAPP_NUMBER;
  return NextResponse.redirect(waMeUrl(number, text), 302);
}
