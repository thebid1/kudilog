export interface RateLimitConfig {
  limit: number;
  windowMs: number;
}

export interface RateLimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  resetAtMs: number;
  retryAfterSeconds: number;
}

interface BucketEntry {
  timestamps: number[];
}

export class SlidingWindowRateLimiter {
  private readonly buckets = new Map<string, BucketEntry>();

  check(
    key: string,
    config: RateLimitConfig,
    nowMs = Date.now(),
  ): RateLimitResult {
    const windowStart = nowMs - config.windowMs;
    const entry = this.buckets.get(key) ?? { timestamps: [] };

    const active = entry.timestamps.filter((ts) => ts > windowStart);

    if (active.length >= config.limit) {
      const oldest = active[0] ?? nowMs;
      const resetAtMs = oldest + config.windowMs;
      const retryAfterSeconds = Math.max(
        1,
        Math.ceil((resetAtMs - nowMs) / 1000),
      );
      entry.timestamps = active;
      this.buckets.set(key, entry);
      return {
        allowed: false,
        limit: config.limit,
        remaining: 0,
        resetAtMs,
        retryAfterSeconds,
      };
    }

    active.push(nowMs);
    entry.timestamps = active;
    this.buckets.set(key, entry);

    if (this.buckets.size > 5000) {
      this.pruneExpired(windowStart);
    }

    const oldest = active[0] ?? nowMs;
    return {
      allowed: true,
      limit: config.limit,
      remaining: Math.max(0, config.limit - active.length),
      resetAtMs: oldest + config.windowMs,
      retryAfterSeconds: 0,
    };
  }

  reset(): void {
    this.buckets.clear();
  }

  private pruneExpired(windowStart: number): void {
    for (const [k, entry] of this.buckets.entries()) {
      const latest = entry.timestamps.at(-1) ?? 0;
      if (latest <= windowStart) {
        this.buckets.delete(k);
      }
    }
  }
}

export const globalApiRateLimiter = new SlidingWindowRateLimiter();

export function getRateLimitClientKey(request: Request, routeTag: string): string {
  const forwarded = request.headers.get("x-forwarded-for");
  const ip =
    forwarded?.split(",")[0]?.trim() ||
    request.headers.get("x-real-ip")?.trim() ||
    "local";
  return `${routeTag}:${ip}`;
}
