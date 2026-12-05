/**
 * Lightweight in-memory sliding-window rate limiter for public demo mutation endpoints
 * (SECURITY.md §3 — prevents abuse of live testnet wallets & LLM quota).
 */
const buckets = new Map<string, { count: number; resetAt: number }>();

export function checkRateLimit(
  req: Request,
  bucketName: string,
  maxRequests = 20,
  windowMs = 60_000,
): { allowed: boolean; retryAfterSec?: number } {
  const forwarded = req.headers.get("x-forwarded-for");
  const ip = forwarded?.split(",")[0]?.trim() || "local";
  const key = `${bucketName}:${ip}`;
  const now = Date.now();
  const current = buckets.get(key);

  if (!current || now >= current.resetAt) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true };
  }

  if (current.count >= maxRequests) {
    return {
      allowed: false,
      retryAfterSec: Math.max(1, Math.ceil((current.resetAt - now) / 1000)),
    };
  }

  current.count += 1;
  return { allowed: true };
}
