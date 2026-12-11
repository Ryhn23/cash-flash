import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { eq, and, or } from 'drizzle-orm';
import { v4 as uuidv4 } from 'uuid';
import { db } from '../db/index.js';
import { cashAccounts, transactions, type FinancialGroup } from '../db/schema.js';
import { stripHtml } from '../utils/security.js';
import { SUPPORTED_CURRENCIES, roundForCurrency } from '../utils/currency.js';
import { authMiddleware } from '../middleware/auth.js';
import { csrfProtection } from '../middleware/csrf.js';
import { requireGroupAccess } from '../middleware/rbac.js';
import { recordAuditLog } from '../services/audit.js';
import { getGroupAccountBalances } from '../services/accounts.js';
import type { AppEnv } from '../types/env.js';

export const accountsRouter = new Hono<AppEnv>();

accountsRouter.use('*', authMiddleware, csrfProtection);

const accountInputSchema = z.object({
  name: z.string().trim().min(2, 'Nama rekening minimal 2 karakter').max(80).transform(stripHtml),
  accountType: z.enum(['CASH', 'BANK', 'EWALLET', 'PETTY_CASH']).default('CASH'),
  accountNumber: z
    .string()
    .trim()
    .max(60)
    .transform((v) => (v ? stripHtml(v) : null))
    .nullable()
    .optional(),
  currency: z.enum(SUPPORTED_CURRENCIES).nullable().optional(),
  initialBalance: z.number().finite().min(0, 'Saldo awal tidak boleh negatif').default(0),
  isDefault: z.number().int().min(0).max(1).optional(),
});

// GET /api/groups/:groupId/accounts
accountsRouter.get('/:groupId/accounts', requireGroupAccess('VIEWER'), async (c) => {
  const groupId = c.req.param('groupId');
  const accounts = getGroupAccountBalances(groupId);
  const totalBalance = accounts.reduce((sum, a) => sum + a.currentBalance, 0);
  return c.json({ success: true, accounts, totalBalance });
});

// POST /api/groups/:groupId/accounts
accountsRouter.post(
  '/:groupId/accounts',
  requireGroupAccess('GROUP_MANAGER'),
  zValidator('json', accountInputSchema),
  async (c) => {
    const actor = c.get('user');
    const groupId = c.req.param('groupId');
    const group = c.get('group') as FinancialGroup;
    const body = c.req.valid('json');
    const initialBalance = roundForCurrency(body.initialBalance, group.currency);

    const existing = db
      .select({ id: cashAccounts.id })
      .from(cashAccounts)
      .where(and(eq(cashAccounts.groupId, groupId), eq(cashAccounts.name, body.name)))
      .get();

    if (existing) {
      return c.json({ success: false, error: 'Nama rekening sudah digunakan di grup ini' }, 400);
    }

    const id = uuidv4();
    const isDefault = body.isDefault === 1 ? 1 : 0;

    db.transaction((tx) => {
      if (isDefault === 1) {
        tx.update(cashAccounts).set({ isDefault: 0 }).where(eq(cashAccounts.groupId, groupId)).run();
      }
      tx.insert(cashAccounts)
        .values({
          id,
          groupId,
          name: body.name,
          accountType: body.accountType,
          accountNumber: body.accountNumber || null,
          currency: body.currency ?? null,
          initialBalance,
          isDefault,
        })
        .run();
    });

    const created = db.select().from(cashAccounts).where(eq(cashAccounts.id, id)).get();

    recordAuditLog({
      groupId,
      actorId: actor.id,
      action: 'CREATE_ACCOUNT',
      entityType: 'ACCOUNT',
      entityId: id,
      newValues: {
        name: body.name,
        accountType: body.accountType,
        currency: body.currency ?? null,
        initialBalance,
      },
    });

    return c.json({ success: true, account: created });
  }
);

// PATCH /api/groups/:groupId/accounts/:accountId
accountsRouter.patch(
  '/:groupId/accounts/:accountId',
  requireGroupAccess('GROUP_MANAGER'),
  zValidator('json', accountInputSchema.partial()),
  async (c) => {
    const actor = c.get('user');
    const groupId = c.req.param('groupId');
    const accountId = c.req.param('accountId');
    const group = c.get('group') as FinancialGroup;
    const body = c.req.valid('json');

    const current = db
      .select()
      .from(cashAccounts)
      .where(and(eq(cashAccounts.id, accountId), eq(cashAccounts.groupId, groupId)))
      .get();

    if (!current) {
      return c.json({ success: false, error: 'Rekening tidak ditemukan pada grup ini' }, 404);
    }

    if (body.name && body.name !== current.name) {
      const dup = db
        .select({ id: cashAccounts.id })
        .from(cashAccounts)
        .where(and(eq(cashAccounts.groupId, groupId), eq(cashAccounts.name, body.name)))
        .get();
      if (dup) {
        return c.json({ success: false, error: 'Nama rekening sudah digunakan di grup ini' }, 400);
      }
    }

    const updates: Record<string, unknown> = {};
    if (body.name !== undefined) updates.name = body.name;
    if (body.accountType !== undefined) updates.accountType = body.accountType;
    if (body.accountNumber !== undefined) updates.accountNumber = body.accountNumber;
    if (body.currency !== undefined) updates.currency = body.currency;
    if (body.initialBalance !== undefined) updates.initialBalance = roundForCurrency(body.initialBalance, group.currency);
    if (body.isDefault !== undefined) updates.isDefault = body.isDefault;

    db.transaction((tx) => {
      if (body.isDefault === 1) {
        tx.update(cashAccounts).set({ isDefault: 0 }).where(eq(cashAccounts.groupId, groupId)).run();
      }
      if (Object.keys(updates).length > 0) {
        tx.update(cashAccounts)
          .set(updates)
          .where(and(eq(cashAccounts.id, accountId), eq(cashAccounts.groupId, groupId)))
          .run();
      }
    });

    const updated = db.select().from(cashAccounts).where(eq(cashAccounts.id, accountId)).get();

    recordAuditLog({
      groupId,
      actorId: actor.id,
      action: 'UPDATE_ACCOUNT',
      entityType: 'ACCOUNT',
      entityId: accountId,
      oldValues: {
        name: current.name,
        accountType: current.accountType,
        currency: current.currency,
        initialBalance: current.initialBalance,
        isDefault: current.isDefault,
      },
      newValues: updates,
    });

    return c.json({ success: true, account: updated });
  }
);

// DELETE /api/groups/:groupId/accounts/:accountId
accountsRouter.delete(
  '/:groupId/accounts/:accountId',
  requireGroupAccess('GROUP_MANAGER'),
  async (c) => {
    const actor = c.get('user');
    const groupId = c.req.param('groupId');
    const accountId = c.req.param('accountId');

    const current = db
      .select()
      .from(cashAccounts)
      .where(and(eq(cashAccounts.id, accountId), eq(cashAccounts.groupId, groupId)))
      .get();

    if (!current) {
      return c.json({ success: false, error: 'Rekening tidak ditemukan pada grup ini' }, 404);
    }

    const allAccounts = db
      .select({ id: cashAccounts.id })
      .from(cashAccounts)
      .where(eq(cashAccounts.groupId, groupId))
      .all();

    if (allAccounts.length <= 1) {
      return c.json({ success: false, error: 'Minimal harus ada 1 rekening kas di dalam grup' }, 400);
    }

    const usedTx = db
      .select({ id: transactions.id })
      .from(transactions)
      .where(
        and(
          eq(transactions.groupId, groupId),
          or(eq(transactions.accountId, accountId), eq(transactions.transferAccountId, accountId))
        )
      )
      .get();

    if (usedTx) {
      return c.json(
        { success: false, error: 'Rekening masih digunakan pada transaksi dan tidak dapat dihapus' },
        400
      );
    }

    db.delete(cashAccounts)
      .where(and(eq(cashAccounts.id, accountId), eq(cashAccounts.groupId, groupId)))
      .run();

    recordAuditLog({
      groupId,
      actorId: actor.id,
      action: 'DELETE_ACCOUNT',
      entityType: 'ACCOUNT',
      entityId: accountId,
      oldValues: { name: current.name, accountType: current.accountType },
    });

    return c.json({ success: true, message: 'Rekening berhasil dihapus' });
  }
);
