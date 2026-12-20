/**
 * Token bucket for the public form endpoints. In-process for now; P1-11 moves
 * the counters into Postgres so they survive a restart and a second app
 * container. DPR §3.1, §6.1
 */

type Bucket = { count: number; resetAt: number };
const buckets = new Map<string, Bucket>();

export function rateLimit(key: string, limit: number, windowMs: number): boolean {
  const now = Date.now();
  // Keys come from visitors, so the map must not be able to grow for ever.
  if (buckets.size > 20_000) for (const [k, b] of buckets) if (b.resetAt < now) buckets.delete(k);
  const bucket = buckets.get(key);

  if (!bucket || bucket.resetAt < now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (bucket.count >= limit) return false;

  bucket.count += 1;
  return true;
}

/** Best-effort client address behind Caddy. */
export function clientIp(headers: Headers): string {
  return (
    headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    headers.get("x-real-ip") ||
    "unknown"
  );
}
