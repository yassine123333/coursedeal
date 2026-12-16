/**
 * Simple in-memory sliding-window rate limiter, keyed by IP. Good enough for this scale (no
 * Redis): each server instance keeps its own counters, which resets on redeploy. Not shared
 * across instances, which is an acceptable tradeoff for a small marketplace's public forms.
 */

type Bucket = { hits: number[] };

const buckets = new Map<string, Bucket>();

/** Periodically forget keys with no recent hits so the map doesn't grow unbounded. */
function sweep(windowMs: number) {
  const cutoff = Date.now() - windowMs;
  for (const [key, bucket] of buckets) {
    bucket.hits = bucket.hits.filter((t) => t > cutoff);
    if (bucket.hits.length === 0) buckets.delete(key);
  }
}

export interface RateLimitResult {
  ok: boolean;
  remaining: number;
}

/**
 * Returns whether `key` is still within `limit` hits per `windowMs`. Records a hit on every
 * call, including ones that are rejected, so retries don't reset the window.
 */
export function rateLimit(key: string, limit: number, windowMs: number): RateLimitResult {
  const now = Date.now();
  const cutoff = now - windowMs;
  let bucket = buckets.get(key);
  if (!bucket) {
    bucket = { hits: [] };
    buckets.set(key, bucket);
  }
  bucket.hits = bucket.hits.filter((t) => t > cutoff);
  bucket.hits.push(now);

  if (buckets.size > 10_000) sweep(windowMs);

  const ok = bucket.hits.length <= limit;
  return { ok, remaining: Math.max(0, limit - bucket.hits.length) };
}

/** Best-effort client IP from standard proxy headers (Cloudflare/Vercel-style). */
export function clientIp(request: Request): string {
  const headers = request.headers;
  return (
    headers.get("cf-connecting-ip") ??
    headers.get("x-real-ip") ??
    headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    "unknown"
  );
}
