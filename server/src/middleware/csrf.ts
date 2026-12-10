import crypto from 'node:crypto';
import type { MiddlewareHandler } from 'hono';
import type { Session } from '../db/schema.js';
import type { AppEnv } from '../types/env.js';

function isAllowedOriginOrReferer(rawUrl: string, host: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.host === host) {
      return true;
    }
    if (
      process.env.NODE_ENV !== 'production' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

function timingSafeCsrfEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length || bufA.length === 0) {
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

export const csrfProtection: MiddlewareHandler<AppEnv> = async (c, next) => {
  const method = c.req.method.toUpperCase();

  // Safe HTTP methods do not mutate state
  if (['GET', 'HEAD', 'OPTIONS'].includes(method)) {
    return await next();
  }

  // Exempt public auth routes from session-bound CSRF (they create the session)
  const path = c.req.path;
  if (path === '/api/auth/login' || path === '/api/auth/csrf') {
    return await next();
  }

  // 1. Origin / Referer verification
  const origin = c.req.header('origin');
  const referer = c.req.header('referer');
  const host = c.req.header('host');

  if (origin && host && !isAllowedOriginOrReferer(origin, host)) {
    return c.json({ success: false, error: 'CSRF Defense: Invalid request Origin' }, 403);
  }
  if (!origin && referer && host && !isAllowedOriginOrReferer(referer, host)) {
    return c.json({ success: false, error: 'CSRF Defense: Invalid request Referer' }, 403);
  }

  // 2. Double-Submit / Session-bound X-CSRF-Token header verification
  const session = c.get('session') as Session | undefined;
  if (session) {
    const clientCsrfToken = c.req.header('x-csrf-token') || '';
    if (!timingSafeCsrfEqual(clientCsrfToken, session.csrfToken)) {
      return c.json(
        {
          success: false,
          error: 'CSRF Defense: Token CSRF tidak valid atau hilang. Muat ulang halaman.',
        },
        403
      );
    }
  }

  await next();
};
