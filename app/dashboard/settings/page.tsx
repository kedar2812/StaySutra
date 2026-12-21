import { can, currentSessionId, requireUser } from "@/lib/server/auth";
import { db } from "@/lib/server/db";
import { getContent } from "@/lib/content";
import { listBackups } from "@/lib/server/backup/store";
import { MAIL_PROBLEM } from "@/lib/server/notify";
import { listArchive } from "./archive-actions";
import { settingsHub } from "./hub-data";
import { SettingsScreen } from "./SettingsScreen";

/** Formatted here, in Indian time, so the server and the browser agree on the day. */
const day = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" });

export const metadata = { title: "Settings" };

export default async function SettingsPage() {
  const me = await requireUser();
  const owner = can(me.role, "backup.manage");
  const [sessions, here, { site }, backups, media, video, archive, mailProblem] = await Promise.all([
    db.session.findMany({
      where: { userId: me.id, expiresAt: { gt: new Date() } },
      orderBy: { createdAt: "desc" },
      select: { id: true, createdAt: true, userAgent: true },
    }),
    currentSessionId(),
    getContent(),
    owner ? listBackups() : [],
    db.media.aggregate({ _count: true, _sum: { sizeBytes: true } }),
    db.propertyVideo.aggregate({ where: { status: "READY" }, _count: true, _sum: { sizeBytes: true } }),
    listArchive(),
    db.siteSetting.findUnique({ where: { key: MAIL_PROBLEM } }),
  ]);
  const s = site.settings;
  const emailOn = Boolean(process.env.RESEND_API_KEY?.trim());
  const last = backups.find((b) => b.kind === "full");

  return (
    <SettingsScreen
      user={{ name: me.name, email: me.email }}
      // The id is the stored hash of a live session; the browser has no use for it.
      devices={sessions.map((d) => ({ name: deviceName(d.userAgent), since: day.format(d.createdAt), here: d.id === here }))}
      emailOn={emailOn}
      archive={archive}
      hub={await settingsHub(me, { devices: sessions.length, emailOn, emailFailed: emailOn && Boolean(mailProblem), archived: archive.length, googleOn: Boolean(s.googleAnalyticsId || process.env.NEXT_PUBLIC_GA4_ID), lastBackup: last ? day.format(new Date(last.at)) : null, phone: s.phone })}
      backup={owner ? { files: backups, photos: media._count, videos: video._count, fileBytes: (media._sum.sizeBytes ?? 0) + (video._sum.sizeBytes ?? 0) } : null}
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
              emailEachEnquiry: s.emailEachEnquiry,
              emailSummary: s.emailSummary,
              googleAnalyticsId: s.googleAnalyticsId,
              googleVerification: s.googleVerification,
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
