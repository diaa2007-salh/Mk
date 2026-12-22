import "server-only";

import { createHash } from "node:crypto";
import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";
import { getEnvironment } from "@/lib/env";

export interface RateLimitOptions {
  limit: number;
  windowSeconds: number;
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  resetAt: number;
}

const localWindows = new Map<string, { count: number; expiresAt: number }>();
const distributedLimiters = new Map<string, Ratelimit>();
let redis: Redis | undefined;

function hashIdentifier(identifier: string): string {
  return createHash("sha256").update(identifier).digest("hex");
}

function getDistributedLimiter(options: RateLimitOptions): Ratelimit {
  const cacheKey = `${options.limit}:${options.windowSeconds}`;
  const existing = distributedLimiters.get(cacheKey);
  if (existing) {
    return existing;
  }

  redis ??= Redis.fromEnv();
  const limiter = new Ratelimit({
    redis,
    limiter: Ratelimit.slidingWindow(
      options.limit,
      `${options.windowSeconds} s`,
    ),
    prefix: "mk:rate-limit",
    analytics: false,
  });
  distributedLimiters.set(cacheKey, limiter);
  return limiter;
}

export async function checkRateLimit(
  identifier: string,
  options: RateLimitOptions,
): Promise<RateLimitResult> {
  if (
    !Number.isSafeInteger(options.limit) ||
    options.limit < 1 ||
    !Number.isSafeInteger(options.windowSeconds) ||
    options.windowSeconds < 1
  ) {
    throw new Error("Rate limit configuration is invalid");
  }

  const env = getEnvironment();
  const key = hashIdentifier(identifier);

  if (env.UPSTASH_REDIS_REST_URL && env.UPSTASH_REDIS_REST_TOKEN) {
    const result = await getDistributedLimiter(options).limit(key);
    return {
      allowed: result.success,
      remaining: result.remaining,
      resetAt: result.reset,
    };
  }

  const now = Date.now();
  const existing = localWindows.get(key);
  if (!existing || existing.expiresAt <= now) {
    const expiresAt = now + options.windowSeconds * 1000;
    localWindows.set(key, { count: 1, expiresAt });
    return {
      allowed: true,
      remaining: options.limit - 1,
      resetAt: expiresAt,
    };
  }

  existing.count += 1;
  if (localWindows.size > 10_000) {
    for (const [storedKey, window] of localWindows) {
      if (window.expiresAt <= now) {
        localWindows.delete(storedKey);
      }
    }
  }

  return {
    allowed: existing.count <= options.limit,
    remaining: Math.max(0, options.limit - existing.count),
    resetAt: existing.expiresAt,
  };
}
