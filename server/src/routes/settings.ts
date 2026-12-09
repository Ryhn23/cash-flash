import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { and, eq } from 'drizzle-orm';
import { db } from '../db/index.js';
import { appSettings, groupMembers } from '../db/schema.js';
import { authMiddleware } from '../middleware/auth.js';
import { csrfProtection } from '../middleware/csrf.js';
import { stripHtml } from '../utils/security.js';
import { recordAuditLog } from '../services/audit.js';
import type { AppEnv } from '../types/env.js';

export const DEFAULT_BRAND_NAME = 'Next-Cash';
const BRAND_KEY = 'brand_name';

export const settingsRouter = new Hono<AppEnv>();

// Public endpoint so LoginPage and initial boot can display the custom brand
settingsRouter.get('/brand', (c) => {
  const row = db
    .select({ value: appSettings.value })
    .from(appSettings)
    .where(eq(appSettings.key, BRAND_KEY))
    .get();

  const brandName = row?.value?.trim() || DEFAULT_BRAND_NAME;
  return c.json({ success: true, brandName });
});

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

    // Allow SUPER_ADMIN or any user who is a GROUP_MANAGER in at least one group
    let allowed = user.systemRole === 'SUPER_ADMIN';
    if (!allowed) {
      const managerRow = db
        .select({ id: groupMembers.id })
        .from(groupMembers)
        .where(and(eq(groupMembers.userId, user.id), eq(groupMembers.groupRole, 'GROUP_MANAGER')))
        .get();
      allowed = Boolean(managerRow);
    }

    if (!allowed) {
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
    const prevRow = db
      .select({ value: appSettings.value })
      .from(appSettings)
      .where(eq(appSettings.key, BRAND_KEY))
      .get();
    const oldBrand = prevRow?.value || DEFAULT_BRAND_NAME;

    db.insert(appSettings)
      .values({
        key: BRAND_KEY,
        value: nextBrand,
        updatedAt: new Date().toISOString(),
      })
      .onConflictDoUpdate({
        target: appSettings.key,
        set: {
          value: nextBrand,
          updatedAt: new Date().toISOString(),
        },
      })
      .run();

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
