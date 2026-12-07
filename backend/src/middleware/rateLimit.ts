import type { Context, Next } from "hono";
import { getConnInfo } from "hono/bun";

interface RateLimitRecord {
  count: number;
  resetTime: number;
}

interface RateLimitOptions {
  windowMs?: number; // Durasi jendela waktu dalam ms (default: 1 menit)
  max?: number; // Maksimal request dalam windowMs (default: 60)
  message?: string;
  keyGenerator?: (c: Context) => string;
}

/**
 * In-memory store untuk rate limiter.
 * Menggunakan cleanup otomatis berkala agar tidak memicu memory leak.
 */
const rateLimitStore = new Map<string, RateLimitRecord>();
const MAX_RATE_LIMIT_KEYS = 20000;

function pruneRateLimitStore(now: number) {
  for (const [key, record] of rateLimitStore.entries()) {
    if (record.resetTime <= now) {
      rateLimitStore.delete(key);
    }
  }
  while (rateLimitStore.size > MAX_RATE_LIMIT_KEYS) {
    const oldestKey = rateLimitStore.keys().next().value;
    if (!oldestKey) break;
    rateLimitStore.delete(oldestKey);
  }
}

function resolveClientIp(c: Context): string {
  if (process.env.TRUST_PROXY === "true") {
    const realIp = c.req.header("x-real-ip")?.trim();
    if (realIp) return realIp;
    const forwarded = c.req.header("x-forwarded-for");
    if (forwarded) {
      const candidate = forwarded.split(",")[0]?.trim();
      if (candidate) return candidate;
    }
  }
  try {
    const remoteIp = getConnInfo(c)?.remote?.address?.trim();
    if (remoteIp) return remoteIp;
  } catch {
    // Request came through test harness app.request() without an underlying Bun server socket.
  }
  return "direct-client";
}

// Cleanup timer setiap 5 menit
setInterval(() => {
  pruneRateLimitStore(Date.now());
}, 5 * 60 * 1000).unref();

export function rateLimit(options: RateLimitOptions = {}) {
  const windowMs = options.windowMs ?? 60 * 1000;
  const max = options.max ?? 60;
  const message =
    options.message ?? "Terlalu banyak permintaan, silakan coba lagi beberapa saat lagi.";

  return async (c: Context, next: Next) => {
    const ip = resolveClientIp(c);
    const key = options.keyGenerator
      ? options.keyGenerator(c)
      : `${ip}:${c.req.path}`;

    const now = Date.now();
    if (rateLimitStore.size >= MAX_RATE_LIMIT_KEYS && !rateLimitStore.has(key)) {
      pruneRateLimitStore(now);
    }
    let record = rateLimitStore.get(key);

    if (!record || record.resetTime <= now) {
      record = {
        count: 1,
        resetTime: now + windowMs,
      };
      rateLimitStore.set(key, record);
    } else {
      record.count += 1;
    }

    const remaining = Math.max(0, max - record.count);
    const resetSeconds = Math.ceil((record.resetTime - now) / 1000);

    c.header("X-RateLimit-Limit", max.toString());
    c.header("X-RateLimit-Remaining", remaining.toString());
    c.header("X-RateLimit-Reset", resetSeconds.toString());

    if (record.count > max) {
      c.header("Retry-After", resetSeconds.toString());
      return c.json(
        {
          success: false,
          message,
          retryAfterSeconds: resetSeconds,
        },
        429
      );
    }

    await next();
  };
}
