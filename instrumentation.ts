/**
 * Runs once when the Next server boots.
 *
 * On the VPS the app is one long-running Node process, so it keeps every
 * connected calendar fresh by itself — no cron container, no extra service.
 * Serverless hosts (Vercel) skip this and use /api/cron/calendar-sync instead.
 * Set CALENDAR_SYNC=off to disable it, e.g. on a second app container.
 */
export async function register() {
  // Written as a plain `if` so the edge build drops the import altogether.
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { startCalendarSync, resumeVideos, recoverForms, startSummary } = await import("./instrumentation-node");
    startCalendarSync();
    resumeVideos();
    recoverForms();
    startSummary();
  }
}
