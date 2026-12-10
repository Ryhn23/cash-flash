import type { MiddlewareHandler } from 'hono';

interface RateLimitRecord {
  count: number;
  resetAt: number;
}

const MAX_KEYS = 10000;
const rateLimitStores = new Map<string, Map<string, RateLimitRecord>>();

export function getClientIp(c: any): string {
  if (process.env.TRUST_PROXY === 'true') {
    const forwarded = c.req.header('x-forwarded-for');
    if (forwarded) {
      const firstIp = forwarded.split(',')[0].trim();
      if (firstIp) return firstIp;
    }
  }
  const socketAddr = (c.env as any)?.incoming?.socket?.remoteAddress;
  return socketAddr || '127.0.0.1';
}

export function resetRateLimitStores(): void {
  for (const store of rateLimitStores.values()) {
    store.clear();
  }
}

export function rateLimit(options: {
  storeName: string;
  max: number;
  windowMs: number;
  keyGenerator?: (c: any) => Promise<string> | string;
  message?: string;
}): MiddlewareHandler {
  if (!rateLimitStores.has(options.storeName)) {
    rateLimitStores.set(options.storeName, new Map());
  }
  const store = rateLimitStores.get(options.storeName)!;

  // Periodically clean up expired entries
  const cleanupTimer = setInterval(() => {
    const now = Date.now();
    for (const [key, record] of store.entries()) {
      if (record.resetAt <= now) {
        store.delete(key);
      }
    }
  }, 60000);
  cleanupTimer.unref();

  return async (c, next) => {
    const now = Date.now();
    const key = options.keyGenerator ? await options.keyGenerator(c) : getClientIp(c);

    const record = store.get(key);

    if (!record || record.resetAt <= now) {
      if (!record && store.size >= MAX_KEYS) {
        for (const [k, r] of store.entries()) {
          if (r.resetAt <= now) {
            store.delete(k);
          }
        }
        if (store.size >= MAX_KEYS) {
          const oldestKey = store.keys().next().value;
          if (oldestKey !== undefined) {
            store.delete(oldestKey);
          }
        }
      }
      store.set(key, { count: 1, resetAt: now + options.windowMs });
    } else {
      record.count += 1;
      if (record.count > options.max) {
        const retryAfterSeconds = Math.ceil((record.resetAt - now) / 1000);
        c.header('Retry-After', retryAfterSeconds.toString());
        return c.json(
          {
            success: false,
            error: options.message || 'Terlalu banyak permintaan. Silakan coba beberapa saat lagi.',
            retryAfterSeconds,
          },
          429
        );
      }
    }

    await next();
  };
}
