import { can, currentSessionId, requireUser } from "@/lib/server/auth";
import { db } from "@/lib/server/db";
import { getContent } from "@/lib/content";
import { SettingsScreen } from "./SettingsScreen";

/** Formatted here, in Indian time, so the server and the browser agree on the day. */
const day = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" });

export const metadata = { title: "Settings" };

export default async function SettingsPage() {
  const me = await requireUser();
  const [sessions, here, { site }] = await Promise.all([
    db.session.findMany({
      where: { userId: me.id, expiresAt: { gt: new Date() } },
      orderBy: { createdAt: "desc" },
      select: { id: true, createdAt: true, userAgent: true },
    }),
    currentSessionId(),
    getContent(),
  ]);
  const s = site.settings;

  return (
    <SettingsScreen
      user={{ name: me.name, email: me.email }}
      // The id is the stored hash of a live session; the browser has no use for it.
      devices={sessions.map((d) => ({ name: deviceName(d.userAgent), since: day.format(d.createdAt), here: d.id === here }))}
      emailOn={Boolean(process.env.RESEND_API_KEY?.trim())}
      business={
        can(me.role, "content.edit")
          ? {
              whatsappNumber: s.whatsappNumber,
              phone: s.phone,
              email: s.email,
              instagram: s.instagram,
              instagramHandle: s.instagramHandle,
              officeLocality: s.officeLocality,
              responseTime: s.responseTime,
              announcement: s.announcement,
              cancellation: s.policies.cancellation,
            }
          : null
      }
    />
  );
}

/** "Chrome on Windows" — enough to recognise your own phone in the list. */
function deviceName(ua: string | null) {
  if (!ua) return "Unknown device";
  const browser = /Edg\//.test(ua) ? "Edge" : /OPR\//.test(ua) ? "Opera" : /Firefox\/|FxiOS/.test(ua) ? "Firefox" : /Chrome\/|CriOS/.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "Browser";
  const system = /iPhone/.test(ua) ? "iPhone" : /iPad/.test(ua) ? "iPad" : /Android/.test(ua) ? "Android" : /Windows/.test(ua) ? "Windows" : /Mac OS X/.test(ua) ? "Mac" : /Linux/.test(ua) ? "Linux" : null;
  return system ? `${browser} on ${system}` : browser;
}
