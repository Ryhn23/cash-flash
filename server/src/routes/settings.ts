import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { and, eq } from 'drizzle-orm';
import fs from 'node:fs';
import path from 'node:path';
import { v4 as uuidv4 } from 'uuid';
import { db } from '../db/index.js';
import { appSettings, groupMembers, type User } from '../db/schema.js';
import { authMiddleware } from '../middleware/auth.js';
import { csrfProtection } from '../middleware/csrf.js';
import { stripHtml } from '../utils/security.js';
import { recordAuditLog } from '../services/audit.js';
import { UPLOAD_DIR, verifyMagicBytes, stripExifFromJpeg } from '../services/upload.js';
import type { AppEnv } from '../types/env.js';

export const DEFAULT_BRAND_NAME = 'NextCash';
export const DEFAULT_LOGIN_BG_URL = '/images/login-bg.jpg';
const BRAND_KEY = 'brand_name';
const ORG_KEY = 'organization_name';
const BG_MODE_KEY = 'login_bg_mode';
const BG_FILE_KEY = 'login_bg_file';
const BG_BLUR_KEY = 'login_bg_blur';
const BG_OVERLAY_KEY = 'login_bg_overlay';

export type LoginBgMode = 'default' | 'custom' | 'none';

export interface LoginAppearance {
  bgMode: LoginBgMode;
  bgUrl: string | null;
  blur: number;
  overlay: number;
}

function getSetting(key: string): string | null {
  const row = db
    .select({ value: appSettings.value })
    .from(appSettings)
    .where(eq(appSettings.key, key))
    .get();
  return row?.value ?? null;
}

function upsertSetting(key: string, value: string) {
  const now = new Date().toISOString();
  db.insert(appSettings)
    .values({ key, value, updatedAt: now })
    .onConflictDoUpdate({
      target: appSettings.key,
      set: { value, updatedAt: now },
    })
    .run();
}

function canManageAppSettings(user: User): boolean {
  if (user.systemRole === 'SUPER_ADMIN') return true;
  const managerRow = db
    .select({ id: groupMembers.id })
    .from(groupMembers)
    .where(and(eq(groupMembers.userId, user.id), eq(groupMembers.groupRole, 'GROUP_MANAGER')))
    .get();
  return Boolean(managerRow);
}

function clampInt(raw: string | null, fallback: number, min: number, max: number): number {
  const num = raw !== null ? Number(raw) : NaN;
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, Math.round(num)));
}

function removeCustomBgFile(filename: string | null) {
  if (!filename) return;
  const safeName = path.basename(filename);
  const fullPath = path.join(UPLOAD_DIR, safeName);
  if (fs.existsSync(fullPath)) {
    try {
      fs.unlinkSync(fullPath);
    } catch {
      // ignore cleanup errors
    }
  }
}

export function getLoginAppearance(): LoginAppearance {
  const rawMode = getSetting(BG_MODE_KEY);
  const customFile = getSetting(BG_FILE_KEY);
  const blur = clampInt(getSetting(BG_BLUR_KEY), 6, 0, 24);
  const overlay = clampInt(getSetting(BG_OVERLAY_KEY), 55, 20, 80);

  let bgMode: LoginBgMode =
    rawMode === 'custom' || rawMode === 'none' || rawMode === 'default' ? rawMode : 'default';

  if (bgMode === 'custom') {
    const safeName = customFile ? path.basename(customFile) : '';
    const fullPath = safeName ? path.join(UPLOAD_DIR, safeName) : '';
    if (!safeName || !fs.existsSync(fullPath)) {
      bgMode = 'default';
    }
  }

  let bgUrl: string | null = DEFAULT_LOGIN_BG_URL;
  if (bgMode === 'none') {
    bgUrl = null;
  } else if (bgMode === 'custom' && customFile) {
    bgUrl = `/api/settings/login-bg/file?v=${encodeURIComponent(path.basename(customFile))}`;
  }

  return { bgMode, bgUrl, blur, overlay };
}

export const settingsRouter = new Hono<AppEnv>();

// Public endpoint so LoginPage and initial boot can display the brand & organization
settingsRouter.get('/brand', (c) => {
  const val = getSetting(BRAND_KEY)?.trim();
  const brandName = val && val !== 'Next-Cash' && val !== 'CashNext' ? val : DEFAULT_BRAND_NAME;
  const organizationName = (getSetting(ORG_KEY) || '').trim();
  return c.json({ success: true, brandName, organizationName });
});

const updateOrgSchema = z.object({
  organizationName: z.string().trim().max(80),
});

settingsRouter.patch(
  '/organization',
  authMiddleware,
  csrfProtection,
  zValidator('json', updateOrgSchema),
  async (c) => {
    const user = c.get('user');
    if (!canManageAppSettings(user)) {
      return c.json(
        {
          success: false,
          error: 'Hanya Pengelola Grup atau Super Admin yang dapat mengubah nama organisasi.',
        },
        403
      );
    }

    const { organizationName } = c.req.valid('json');
    const sanitized = stripHtml(organizationName).trim();

    if (organizationName.trim().length > 0 && sanitized.length === 0) {
      return c.json({ success: false, error: 'Nama organisasi tidak valid.' }, 400);
    }

    const oldOrg = (getSetting(ORG_KEY) || '').trim();
    upsertSetting(ORG_KEY, sanitized);

    recordAuditLog({
      actorId: user.id,
      action: 'UPDATE_ORGANIZATION_SETTINGS',
      entityType: 'APP_SETTINGS',
      entityId: ORG_KEY,
      oldValues: { organizationName: oldOrg },
      newValues: { organizationName: sanitized },
      ipAddress: c.req.header('x-forwarded-for') || null,
    });

    return c.json({
      success: true,
      brandName: DEFAULT_BRAND_NAME,
      organizationName: sanitized,
    });
  }
);

const updateBrandSchema = z.object({
  brandName: z.string().trim().max(50),
});

settingsRouter.patch(
  '/brand',
  authMiddleware,
  csrfProtection,
  zValidator('json', updateBrandSchema),
  async (c) => {
    const user = c.get('user');
    if (!canManageAppSettings(user)) {
      return c.json(
        {
          success: false,
          error: 'Hanya Pengelola Grup atau Super Admin yang dapat mengubah nama brand.',
        },
        403
      );
    }

    const { brandName } = c.req.valid('json');
    const sanitized = stripHtml(brandName).trim();

    if (brandName.trim().length > 0 && sanitized.length === 0) {
      return c.json({ success: false, error: 'Nama brand tidak valid.' }, 400);
    }
    if (sanitized.length > 50) {
      return c.json({ success: false, error: 'Nama brand maksimal 50 karakter.' }, 400);
    }

    const nextBrand = sanitized || DEFAULT_BRAND_NAME;
    const oldBrand = getSetting(BRAND_KEY) || DEFAULT_BRAND_NAME;
    upsertSetting(BRAND_KEY, nextBrand);

    recordAuditLog({
      actorId: user.id,
      action: 'UPDATE_BRAND_SETTINGS',
      entityType: 'APP_SETTINGS',
      entityId: BRAND_KEY,
      oldValues: { brandName: oldBrand },
      newValues: { brandName: nextBrand },
      ipAddress: c.req.header('x-forwarded-for') || null,
    });

    return c.json({ success: true, brandName: nextBrand });
  }
);

// Public endpoint so LoginPage loads appearance before authentication
settingsRouter.get('/login-appearance', (c) => {
  return c.json({ success: true, ...getLoginAppearance() });
});

// Public endpoint to serve custom login background safely
settingsRouter.get('/login-bg/file', (c) => {
  const customFile = getSetting(BG_FILE_KEY);
  if (!customFile) {
    return c.json({ success: false, error: 'Background kustom tidak tersedia.' }, 404);
  }
  const safeName = path.basename(customFile);
  const fullPath = path.join(UPLOAD_DIR, safeName);
  if (!fs.existsSync(fullPath)) {
    return c.json({ success: false, error: 'File background tidak ditemukan.' }, 404);
  }

  const ext = path.extname(safeName).toLowerCase();
  const mime =
    ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
  const buf = fs.readFileSync(fullPath);
  c.header('Content-Type', mime);
  c.header('Cache-Control', 'public, max-age=3600');
  return c.body(buf);
});

const updateAppearanceSchema = z.object({
  bgMode: z.enum(['default', 'custom', 'none']).optional(),
  blur: z.number().int().min(0).max(24).optional(),
  overlay: z.number().int().min(20).max(80).optional(),
});

settingsRouter.patch(
  '/login-appearance',
  authMiddleware,
  csrfProtection,
  zValidator('json', updateAppearanceSchema),
  async (c) => {
    const user = c.get('user');
    if (!canManageAppSettings(user)) {
      return c.json(
        {
          success: false,
          error: 'Hanya Pengelola Grup atau Super Admin yang dapat mengubah tampilan halaman masuk.',
        },
        403
      );
    }

    const body = c.req.valid('json');
    const prev = getLoginAppearance();

    if (body.bgMode !== undefined) {
      if (body.bgMode === 'custom') {
        const customFile = getSetting(BG_FILE_KEY);
        const safeName = customFile ? path.basename(customFile) : '';
        if (!safeName || !fs.existsSync(path.join(UPLOAD_DIR, safeName))) {
          return c.json(
            { success: false, error: 'Unggah gambar terlebih dahulu untuk menggunakan mode kustom.' },
            400
          );
        }
      }
      upsertSetting(BG_MODE_KEY, body.bgMode);
    }
    if (body.blur !== undefined) {
      upsertSetting(BG_BLUR_KEY, String(body.blur));
    }
    if (body.overlay !== undefined) {
      upsertSetting(BG_OVERLAY_KEY, String(body.overlay));
    }

    const next = getLoginAppearance();
    recordAuditLog({
      actorId: user.id,
      action: 'UPDATE_LOGIN_APPEARANCE',
      entityType: 'APP_SETTINGS',
      entityId: BG_MODE_KEY,
      oldValues: prev,
      newValues: next,
      ipAddress: c.req.header('x-forwarded-for') || null,
    });

    return c.json({ success: true, ...next });
  }
);

settingsRouter.post('/login-bg', authMiddleware, csrfProtection, async (c) => {
  const user = c.get('user');
  if (!canManageAppSettings(user)) {
    return c.json(
      {
        success: false,
        error: 'Hanya Pengelola Grup atau Super Admin yang dapat mengunggah latar halaman masuk.',
      },
      403
    );
  }

  const formData = await c.req.formData().catch(() => null);
  const file = formData?.get('file');
  if (!file || !(file instanceof File)) {
    return c.json({ success: false, error: 'File gambar wajib dipilih.' }, 400);
  }

  if (file.size > 5 * 1024 * 1024) {
    return c.json({ success: false, error: 'Ukuran gambar maksimal 5MB.' }, 400);
  }

  const rawBuf = Buffer.from(await file.arrayBuffer());
  const detected = verifyMagicBytes(rawBuf);
  if (!detected.valid || !['jpg', 'png', 'webp'].includes(detected.ext)) {
    return c.json(
      { success: false, error: 'Format file harus JPG, PNG, atau WEBP yang valid.' },
      400
    );
  }

  const finalBuf = detected.ext === 'jpg' ? stripExifFromJpeg(rawBuf) : rawBuf;
  const filename = `login-bg-${uuidv4()}.${detected.ext}`;
  const destPath = path.join(UPLOAD_DIR, filename);
  fs.writeFileSync(destPath, finalBuf);

  const oldFile = getSetting(BG_FILE_KEY);
  upsertSetting(BG_FILE_KEY, filename);
  upsertSetting(BG_MODE_KEY, 'custom');
  removeCustomBgFile(oldFile);

  const next = getLoginAppearance();
  recordAuditLog({
    actorId: user.id,
    action: 'UPLOAD_LOGIN_BG',
    entityType: 'APP_SETTINGS',
    entityId: BG_FILE_KEY,
    newValues: { filename, bgMode: next.bgMode },
    ipAddress: c.req.header('x-forwarded-for') || null,
  });

  return c.json({ success: true, ...next });
});

settingsRouter.delete('/login-bg', authMiddleware, csrfProtection, async (c) => {
  const user = c.get('user');
  if (!canManageAppSettings(user)) {
    return c.json(
      {
        success: false,
        error: 'Hanya Pengelola Grup atau Super Admin yang dapat mereset latar halaman masuk.',
      },
      403
    );
  }

  const oldFile = getSetting(BG_FILE_KEY);
  removeCustomBgFile(oldFile);
  upsertSetting(BG_FILE_KEY, '');
  upsertSetting(BG_MODE_KEY, 'default');
  upsertSetting(BG_BLUR_KEY, '6');
  upsertSetting(BG_OVERLAY_KEY, '55');

  const next = getLoginAppearance();
  recordAuditLog({
    actorId: user.id,
    action: 'RESET_LOGIN_BG',
    entityType: 'APP_SETTINGS',
    entityId: BG_MODE_KEY,
    oldValues: { file: oldFile },
    newValues: next,
    ipAddress: c.req.header('x-forwarded-for') || null,
  });

  return c.json({ success: true, ...next });
});
