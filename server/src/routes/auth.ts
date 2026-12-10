import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { eq, lt, and, ne } from 'drizzle-orm';
import { setCookie, deleteCookie } from 'hono/cookie';
import { db } from '../db/index.js';
import { users, sessions } from '../db/schema.js';
import {
  hashPassword,
  verifyPassword,
  generateSessionToken,
  generateCsrfToken,
  hashToken,
  stripHtml,
  validatePasswordStrength,
  PASSWORD_STRENGTH_ERROR,
} from '../utils/security.js';
import { authMiddleware } from '../middleware/auth.js';
import { csrfProtection } from '../middleware/csrf.js';
import { rateLimit, getClientIp } from '../middleware/rate-limit.js';
import { recordAuditLog } from '../services/audit.js';
import type { AppEnv } from '../types/env.js';

export const authRouter = new Hono<AppEnv>();

// Periodic session cleanup: Purge expired sessions once per hour (unref timer)
export function purgeExpiredSessions(): number {
  try {
    const nowIso = new Date().toISOString();
    const res = db.delete(sessions).where(lt(sessions.expiresAt, nowIso)).run();
    return res.changes;
  } catch {
    return 0;
  }
}

const sessionCleanupInterval = setInterval(purgeExpiredSessions, 60 * 60 * 1000);
sessionCleanupInterval.unref();

// Lazily computed dummy Argon2id hash matching hashPassword() parameters (m=19456,t=2,p=1)
// to guarantee constant-time execution and mitigate User Enumeration Timing Attacks
let dummyArgon2HashPromise: Promise<string> | null = null;
function getDummyArgon2Hash(): Promise<string> {
  if (!dummyArgon2HashPromise) {
    dummyArgon2HashPromise = hashPassword('__nextcash_constant_time_dummy__');
  }
  return dummyArgon2HashPromise;
}

// Strict login schema with length bounds to prevent hash-bombing DoS
const loginSchema = z.object({
  email: z
    .string()
    .trim()
    .email('Format email tidak valid')
    .max(254, 'Email maksimal 254 karakter')
    .transform((val) => stripHtml(val).toLowerCase()),
  password: z.string().min(1, 'Kata sandi wajib diisi').max(128, 'Kata sandi maksimal 128 karakter'),
});

// Dual rate limit on login:
// 1. Per IP (15 attempts / 15 min)
// 2. Per normalized email independent of IP (5 attempts / 15 min) to block X-Forwarded-For spoofing
const loginIpRateLimiter = rateLimit({
  storeName: 'login-ip',
  max: process.env.NODE_ENV === 'test' ? 1000 : 15,
  windowMs: 15 * 60 * 1000,
  keyGenerator: (c) => getClientIp(c),
  message: 'Terlalu banyak percobaan masuk dari alamat IP ini. Silakan tunggu 15 menit.',
});

const loginAccountRateLimiter = rateLimit({
  storeName: 'login-account',
  max: process.env.NODE_ENV === 'test' ? 1000 : 5,
  windowMs: 15 * 60 * 1000,
  keyGenerator: async (c) => {
    try {
      const body = await c.req.raw.clone().json();
      const email = typeof body?.email === 'string' ? stripHtml(body.email).trim().toLowerCase() : '';
      return email || `ip:${getClientIp(c)}`;
    } catch {
      return `ip:${getClientIp(c)}`;
    }
  },
  message: 'Terlalu banyak percobaan masuk yang gagal untuk akun ini. Silakan tunggu 15 menit.',
});

// POST /api/auth/login
authRouter.post('/login', loginIpRateLimiter, loginAccountRateLimiter, zValidator('json', loginSchema), async (c) => {
  const { email, password } = c.req.valid('json');

  const user = db.select().from(users).where(eq(users.email, email)).get();

  if (!user || user.isActive !== 1) {
    // Perform dummy Argon2id verification to guarantee constant-time execution
    await verifyPassword(password, await getDummyArgon2Hash());
    return c.json({ success: false, error: 'Email atau kata sandi tidak valid' }, 401);
  }

  const isValidPassword = await verifyPassword(password, user.passwordHash);
  if (!isValidPassword) {
    return c.json({ success: false, error: 'Email atau kata sandi tidak valid' }, 401);
  }

  // Create session and purge stale sessions
  purgeExpiredSessions();
  const rawToken = generateSessionToken();
  const tokenHash = hashToken(rawToken);
  const csrfToken = generateCsrfToken();
  const sessionId = crypto.randomUUID();

  // 7 days expiration
  const nowIso = new Date().toISOString();
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

  const ipAddress = getClientIp(c);
  const userAgent = c.req.header('user-agent') || 'Unknown';

  db.insert(sessions)
    .values({
      id: sessionId,
      userId: user.id,
      tokenHash,
      csrfToken,
      ipAddress,
      userAgent,
      expiresAt,
      lastActiveAt: nowIso,
    })
    .run();

  // Set HTTP-only session cookie
  setCookie(c, 'nextcash_session', rawToken, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'Strict',
    path: '/',
    maxAge: 7 * 24 * 60 * 60,
  });

  return c.json({
    success: true,
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      systemRole: user.systemRole,
    },
    csrfToken,
  });
});

// POST /api/auth/logout
authRouter.post('/logout', authMiddleware, csrfProtection, async (c) => {
  const session = c.get('session');
  if (session) {
    db.delete(sessions).where(eq(sessions.id, session.id)).run();
  }

  deleteCookie(c, 'nextcash_session', { path: '/' });
  return c.json({ success: true, message: 'Berhasil keluar' });
});

// GET /api/auth/me
authRouter.get('/me', authMiddleware, async (c) => {
  const user = c.get('user');
  const session = c.get('session');

  return c.json({
    success: true,
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      systemRole: user.systemRole,
    },
    csrfToken: session?.csrfToken,
  });
});

const changePasswordRateLimiter = rateLimit({
  storeName: 'change-password',
  max: process.env.NODE_ENV === 'test' ? 1000 : 10,
  windowMs: 15 * 60 * 1000,
  keyGenerator: (c) => c.get('user')?.id || getClientIp(c),
  message: 'Terlalu banyak percobaan ubah kata sandi. Silakan tunggu beberapa saat.',
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Kata sandi saat ini wajib diisi').max(128),
  newPassword: z
    .string()
    .min(8, 'Kata sandi minimal 8 karakter')
    .max(128, 'Kata sandi maksimal 128 karakter')
    .refine((val) => validatePasswordStrength(val).valid, PASSWORD_STRENGTH_ERROR),
});

// POST /api/auth/change-password
authRouter.post(
  '/change-password',
  authMiddleware,
  csrfProtection,
  changePasswordRateLimiter,
  zValidator('json', changePasswordSchema),
  async (c) => {
    const user = c.get('user');
    const session = c.get('session');
    const { currentPassword, newPassword } = c.req.valid('json');

    const isCurrentValid = await verifyPassword(currentPassword, user.passwordHash);
    if (!isCurrentValid) {
      return c.json({ success: false, error: 'Kata sandi saat ini tidak sesuai' }, 400);
    }

    const newHash = await hashPassword(newPassword);
    db.update(users)
      .set({ passwordHash: newHash, updatedAt: new Date().toISOString() })
      .where(eq(users.id, user.id))
      .run();

    // Revoke all other active sessions for this user
    if (session) {
      db.delete(sessions)
        .where(and(eq(sessions.userId, user.id), ne(sessions.id, session.id)))
        .run();
    }

    recordAuditLog({
      actorId: user.id,
      action: 'CHANGE_PASSWORD',
      entityType: 'USER',
      entityId: user.id,
      newValues: { passwordChanged: true },
      ipAddress: getClientIp(c),
    });

    return c.json({ success: true, message: 'Kata sandi berhasil diperbarui' });
  }
);
