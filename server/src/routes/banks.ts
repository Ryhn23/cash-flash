import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { asc, eq, and, sql } from 'drizzle-orm';
import { v4 as uuidv4 } from 'uuid';
import { db } from '../db/index.js';
import { banks, groupMembers } from '../db/schema.js';
import { stripHtml } from '../utils/security.js';
import { authMiddleware } from '../middleware/auth.js';
import { csrfProtection } from '../middleware/csrf.js';
import type { AppEnv } from '../types/env.js';

export const banksRouter = new Hono<AppEnv>();

banksRouter.use('*', authMiddleware, csrfProtection);

// Helper to auto-register a bank name in the reusable directory
export function ensureBankExists(rawName?: string | null): void {
  const clean = rawName?.trim();
  if (!clean) return;
  const existing = db
    .select()
    .from(banks)
    .where(sql`LOWER(${banks.name}) = LOWER(${clean})`)
    .get();
  if (!existing) {
    db.insert(banks)
      .values({ id: uuidv4(), name: clean })
      .onConflictDoNothing()
      .run();
  }
}

// GET /api/banks - List all reusable banks
banksRouter.get('/', async (c) => {
  const list = db.select().from(banks).orderBy(asc(banks.name)).all();
  return c.json({ success: true, banks: list });
});

// POST /api/banks - Add a reusable bank (idempotent if name already exists)
banksRouter.post(
  '/',
  zValidator(
    'json',
    z.object({
      name: z.string().trim().min(2, 'Nama bank minimal 2 karakter').max(80).transform(stripHtml),
    })
  ),
  async (c) => {
    const { name } = c.req.valid('json');
    const existing = db
      .select()
      .from(banks)
      .where(sql`LOWER(${banks.name}) = LOWER(${name})`)
      .get();

    if (existing) {
      return c.json({ success: true, bank: existing });
    }

    const id = uuidv4();
    db.insert(banks).values({ id, name }).run();
    const created = db.select().from(banks).where(eq(banks.id, id)).get();
    return c.json({ success: true, bank: created });
  }
);

// DELETE /api/banks/:bankId - Delete a reusable bank (SUPER_ADMIN or GROUP_MANAGER)
banksRouter.delete('/:bankId', async (c) => {
  const user = c.get('user');
  const bankId = c.req.param('bankId');

  if (user.systemRole !== 'SUPER_ADMIN') {
    const managerMembership = db
      .select({ id: groupMembers.id })
      .from(groupMembers)
      .where(and(eq(groupMembers.userId, user.id), eq(groupMembers.groupRole, 'GROUP_MANAGER')))
      .get();
    if (!managerMembership) {
      return c.json({ success: false, error: 'Hanya Pengelola Grup atau Admin yang dapat menghapus bank' }, 403);
    }
  }

  const existing = db.select().from(banks).where(eq(banks.id, bankId)).get();
  if (!existing) {
    return c.json({ success: false, error: 'Bank tidak ditemukan' }, 404);
  }

  db.delete(banks).where(eq(banks.id, bankId)).run();
  return c.json({ success: true, message: 'Bank berhasil dihapus dari daftar' });
});
