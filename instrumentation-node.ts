import { syncAllFeeds } from "./lib/server/calendar";
import { replayIntakeLog } from "./lib/server/intake";
import { morningSummary } from "./lib/server/notify";
import { work as convertVideos } from "./lib/server/video";

/** Carries on with any video a restart interrupted. */
export function resumeVideos() {
  if (process.env.DATABASE_URL && !process.env.VERCEL) setTimeout(() => void convertVideos(), 10_000).unref?.();
}

/** Saves any form that arrived while the database was down. */
export function recoverForms() {
  if (process.env.DATABASE_URL && !process.env.VERCEL) setTimeout(() => void replayIntakeLog().catch((e) => console.error("[intake] replay failed", e)), 5_000).unref?.();
}

/** Looks every ten minutes whether the morning summary is due. */
export function startSummary() {
  if (!process.env.DATABASE_URL || process.env.VERCEL) return;
  setInterval(() => void morningSummary().catch((e) => console.error("[notify] summary failed", e)), 10 * 60_000).unref?.();
}

/** Keeps every connected calendar fresh. Started once, by instrumentation.ts. */
export function startCalendarSync() {
  if (!process.env.DATABASE_URL || process.env.VERCEL || process.env.CALENDAR_SYNC === "off") return;

  const flag = globalThis as unknown as { __staysutraCalendarSync?: boolean };
  if (flag.__staysutraCalendarSync) return;
  flag.__staysutraCalendarSync = true;

  const minutes = Math.max(5, Number(process.env.CALENDAR_SYNC_MINUTES) || 15);

  const run = async () => {
    try {
      const results = await syncAllFeeds();
      const failed = results.filter((r) => !r.ok);
      if (failed.length) console.warn("[calendar] sync failures", failed);
    } catch (error) {
      console.error("[calendar] sync crashed", error);
    }
  };

  // First pass shortly after boot, once the server is serving traffic.
  setTimeout(run, 30_000).unref?.();
  setInterval(run, minutes * 60_000).unref?.();
}
