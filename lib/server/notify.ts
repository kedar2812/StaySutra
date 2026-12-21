import { getContent } from "@/lib/content";
import { adminUrl, waMeUrl } from "@/lib/site";
import { waDigits } from "@/lib/phone";
import { env } from "@/lib/utils";
import { db } from "./db";
import { rateLimit } from "./rate-limit";

/**
 * Tells the team by email that someone has written in.
 *
 * Sent through Resend, to the email address set in Dashboard → Settings (or
 * ENQUIRY_NOTIFY_EMAIL, when that is set on the server). Always called after
 * the enquiry is saved and never throws: a mail problem must not cost an
 * enquiry. Without RESEND_API_KEY nothing is sent. DPR §6.1
 */
export interface Notice {
  subject: string;
  /** Blank values are left out. */
  rows: [label: string, value: string | number | null | undefined][];
  message?: string | null;
  guest: { name: string; phone: string; email?: string | null };
  refCode: string;
  /** Dashboard path, when there is a screen that shows it. */
  path?: string;
}

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export function renderNotice(n: Notice) {
  const rows = n.rows
    .filter(([, v]) => v !== null && v !== undefined && v !== "")
    .map(([label, v]) => [label, String(v)] as const);
  const reply = waMeUrl(waDigits(n.guest.phone), `Hi ${n.guest.name}, this is StaySutra about your enquiry ${n.refCode}.`);
  const links: [string, string][] = [["Reply on WhatsApp", reply]];
  if (n.path) links.push(["Open in the dashboard", adminUrl(n.path)]);

  const text = [
    ...rows.map(([l, v]) => `${l}: ${v}`),
    ...(n.message ? ["", n.message] : []),
    "",
    ...links.map(([l, href]) => `${l}: ${href}`),
  ].join("\n");

  const html = `<div style="font:16px/1.5 system-ui,-apple-system,'Segoe UI',sans-serif;color:#14202e;max-width:560px">
<table style="border-collapse:collapse;width:100%">${rows
    .map(([l, v]) => `<tr><td style="padding:8px 16px 8px 0;color:#5b6675;vertical-align:top;white-space:nowrap">${esc(l)}</td><td style="padding:8px 0;font-weight:600">${esc(v)}</td></tr>`)
    .join("")}</table>
${n.message ? `<p style="margin:16px 0;white-space:pre-wrap">${esc(n.message)}</p>` : ""}
<p style="margin:24px 0">${links
    .map(([l, href], i) => `<a href="${esc(href)}" style="display:inline-block;margin:0 8px 8px 0;padding:12px 18px;border-radius:8px;text-decoration:none;font-weight:600;${i ? "color:#0a1628;border:1px solid #c9d0d8" : "background:#0a1628;color:#fff"}">${esc(l)}</a>`)
    .join("")}</p></div>`;

  return { subject: n.subject.replace(/\s+/g, " ").slice(0, 180), text, html };
}

export async function notifyTeam(n: Notice): Promise<void> {
  if (!emailOn()) return;
  // A flood of forms must not become a flood of mail. Every enquiry is still saved.
  if (!rateLimit("mail:team", 40, 60 * 60 * 1000)) {
    console.warn("[notify] hourly email limit reached, not sent", { refCode: n.refCode });
    return;
  }
  const { site } = await getContent();
  await send({
    to: env(process.env.ENQUIRY_NOTIFY_EMAIL, site.settings.email),
    replyTo: n.guest.email || undefined,
    ref: n.refCode,
    ...renderNotice(n),
  });
}

/**
 * Tells an owner their property arrived. Only once the business's own domain
 * is set up for sending: Resend's shared address may write to nobody else.
 */
export async function thankOwner(o: { name: string; email: string; property: string; refCode: string }): Promise<void> {
  if (!emailOn() || !env(process.env.ENQUIRY_FROM_EMAIL, "")) return;
  if (!rateLimit("mail:owners", 20, 60 * 60 * 1000)) return;
  const { site } = await getContent();
  const lines = [
    `Hi ${o.name.split(" ")[0]},`,
    `Thank you for sending us ${o.property}. We have your details and photos, and will be in touch on WhatsApp or by phone. ${site.settings.responseTime}`,
    `Your reference is ${o.refCode}. To add anything, reply to this email or call ${site.settings.phone}.`,
    "StaySutra",
  ];
  await send({
    to: o.email,
    replyTo: site.settings.email,
    ref: o.refCode,
    subject: `We have your property: ${o.property} (${o.refCode})`.replace(/\s+/g, " ").slice(0, 180),
    text: lines.join("\n\n"),
    html: `<div style="font:16px/1.6 system-ui,-apple-system,'Segoe UI',sans-serif;color:#14202e;max-width:560px">${lines.map((l) => `<p>${esc(l)}</p>`).join("")}</div>`,
  });
}

export const emailOn = () => Boolean(env(process.env.RESEND_API_KEY, ""));

/** Where the last failure is kept, so the dashboard can say so. Cleared by the next one that gets through. */
export const MAIL_PROBLEM = "mailProblem";
const WAITS = [0, 3_000, 20_000];

async function send(m: { to: string; replyTo?: string; subject: string; text: string; html: string; ref: string }): Promise<void> {
  let reason = "";
  for (const wait of WAITS) {
    if (wait) await new Promise((r) => setTimeout(r, wait));
    try {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${env(process.env.RESEND_API_KEY, "")}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          from: env(process.env.ENQUIRY_FROM_EMAIL, "StaySutra <onboarding@resend.dev>"),
          to: [m.to],
          ...(m.replyTo ? { reply_to: m.replyTo } : {}),
          subject: m.subject,
          text: m.text,
          html: m.html,
        }),
        signal: AbortSignal.timeout(10_000),
      });
      if (res.ok) {
        await db.siteSetting.deleteMany({ where: { key: MAIL_PROBLEM } }).catch(() => {});
        return;
      }
      reason = `${res.status} ${(await res.text()).slice(0, 300)}`;
      // A wrong key or address will not fix itself in twenty seconds.
      if (res.status < 500 && res.status !== 429) break;
    } catch (error) {
      reason = String(error).slice(0, 300);
    }
  }
  console.error("[notify] email not sent", { ref: m.ref, reason });
  const value = { at: new Date().toISOString(), ref: m.ref };
  await db.siteSetting.upsert({ where: { key: MAIL_PROBLEM }, create: { key: MAIL_PROBLEM, value }, update: { value } }).catch(() => {});
}
