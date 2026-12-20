import { syncAllFeeds } from "./lib/server/calendar";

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
