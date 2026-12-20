import { connectionProblem, sendWithProgress } from "./connection";

/** Stays under the 9 MB Caddy allows and the 10 MB Next.js does. */
export const CHUNK_BYTES = 8 * 1024 * 1024;

/**
 * Sends a big file a piece at a time. The server says how much it has, so a
 * dropped connection costs one piece, not the whole upload. Waits longer after
 * each failure, and gives up after about two minutes of nothing getting through.
 */
export async function sendInPieces(url: string, file: File, signal: AbortSignal, report: (sent: number, speed: number, note?: string) => void) {
  const began = performance.now();
  let sent = 0;
  let moved = 0;
  let failures = 0;
  while (sent < file.size) {
    const at = sent;
    const piece = file.slice(at, at + CHUNK_BYTES);
    const answer = await sendWithProgress(
      `${url}&offset=${at}`,
      piece,
      (n, total) => {
        const now = (n / total) * piece.size;
        report(at + now, (moved + now) / Math.max(0.5, (performance.now() - began) / 1000));
      },
      signal,
    ).catch((e: unknown) => {
      if (signal.aborted) throw e;
      return null;
    });

    if (answer && (answer.status === 200 || answer.status === 409) && typeof answer.data.have === "number") {
      if (answer.status === 200) moved += piece.size;
      sent = answer.data.have;
      failures = 0;
      continue;
    }
    if (answer && answer.status < 500) throw new Error(typeof answer.data.error === "string" ? answer.data.error : "The upload was refused. Refresh the page and try again.");

    if (++failures > 7) throw new Error(connectionProblem());
    report(sent, 0, navigator.onLine ? "The connection dropped. Trying again…" : "You’re offline. This carries on once you’re back.");
    await new Promise((r) => setTimeout(r, Math.min(30_000, 1000 * 2 ** (failures - 1))));
    if (signal.aborted) throw new Error("cancelled");
  }
}
