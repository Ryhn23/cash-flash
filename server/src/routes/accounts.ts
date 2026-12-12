import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { eq, and, or, inArray } from 'drizzle-orm';
import { v4 as uuidv4 } from 'uuid';
import { db } from '../db/index.js';
import { cashAccounts, fundingSources, transactions, type FinancialGroup } from '../db/schema.js';
import { stripHtml } from '../utils/security.js';
import { SUPPORTED_CURRENCIES, normalizeCurrency, roundForCurrency, buildConversionNote } from '../utils/currency.js';
import { authMiddleware } from '../middleware/auth.js';
import { csrfProtection } from '../middleware/csrf.js';
import { requireGroupAccess } from '../middleware/rbac.js';
import { recordAuditLog } from '../services/audit.js';
import { getGroupAccountBalances } from '../services/accounts.js';
import { getChildSubGroupIds, isSubGroup } from '../services/hierarchy.js';
import { ensureBankExists } from './banks.js';
import { isPeriodClosed, extractPeriod } from '../services/period-lock.js';
import { recalculateGroupAnomalies } from '../services/anomaly.js';
import type { AppEnv } from '../types/env.js';

export const accountsRouter = new Hono<AppEnv>();

accountsRouter.use('*', authMiddleware, csrfProtection);

const accountInputSchema = z.object({
  name: z.string().trim().min(2, 'Nama rekening minimal 2 karakter').max(80).transform(stripHtml),
  accountType: z.enum(['CASH', 'BANK', 'EWALLET', 'PETTY_CASH']).default('CASH'),
  bankName: z
    .string()
    .trim()
    .max(80)
    .transform((v) => (v ? stripHtml(v) : null))
    .nullable()
    .optional(),
  accountNumber: z
    .string()
    .trim()
    .max(60)
    .transform((v) => (v ? stripHtml(v) : null))
    .nullable()
    .optional(),
  currency: z.enum(SUPPORTED_CURRENCIES).nullable().optional(),
  initialBalance: z.number().finite().min(0, 'Saldo awal tidak boleh negatif').default(0),
  exchangeRate: z.number().finite().positive('Kurs konversi harus lebih dari 0').max(1_000_000_000).optional(),
  openingDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Format tanggal harus YYYY-MM-DD').optional(),
  recordAsIncome: z.boolean().optional(),
  fundingSourceId: z.string().uuid().nullable().optional(),
  isDefault: z.number().int().min(0).max(1).optional(),
});

// GET /api/groups/:groupId/accounts
accountsRouter.get('/:groupId/accounts', requireGroupAccess('VIEWER'), async (c) => {
  const groupId = c.req.param('groupId');
  const group = c.get('group') as FinancialGroup;
  const accounts = getGroupAccountBalances(groupId);
  if (isSubGroup(group)) {
    return c.json({
      success: true,
      accounts,
      totalBalance: null,
      balanceHidden: true,
      treasuryGroupId: group.parentId,
    });
  }
  const totalBalance = accounts.reduce((sum, a) => sum + a.currentBalance, 0);
  return c.json({ success: true, accounts, totalBalance, balanceHidden: false });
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
    if (isSubGroup(group)) {
      return c.json({ success: false, error: 'Rekening kas dikelola terpusat di Grup Utama' }, 400);
    }
    const body = c.req.valid('json');
    const baseCurrency = normalizeCurrency(group.currency);
    const accCurrency = body.currency ? normalizeCurrency(body.currency, baseCurrency) : null;
    const isForeignOpening = Boolean(accCurrency && accCurrency !== baseCurrency && body.initialBalance > 0);
    const rate = isForeignOpening ? Number(body.exchangeRate) : 1;

    if (isForeignOpening && (!Number.isFinite(rate) || rate <= 0)) {
      return c.json(
        { success: false, error: 'Kurs konversi wajib diisi dan lebih dari 0 untuk saldo awal mata uang asing' },
        400
      );
    }

    const sourceAmount = accCurrency
      ? roundForCurrency(body.initialBalance, accCurrency)
      : roundForCurrency(body.initialBalance, baseCurrency);
    const convertedInitial = isForeignOpening
      ? roundForCurrency(sourceAmount * rate, baseCurrency)
      : sourceAmount;
    const shouldRecordTx = Boolean(body.recordAsIncome && convertedInitial > 0);
    const txDate = body.openingDate || new Date().toISOString().split('T')[0];
    const openingConversionNote = isForeignOpening
      ? buildConversionNote({
          sourceCurrency: accCurrency!,
          targetCurrency: baseCurrency,
          originalTotalPrice: sourceAmount,
          exchangeRate: rate,
        })
      : null;

    if (shouldRecordTx && isPeriodClosed(groupId, txDate)) {
      return c.json(
        { success: false, error: `Periode ${extractPeriod(txDate)} sudah ditutup buku` },
        403
      );
    }

    if (body.fundingSourceId) {
      const src = db
        .select({ id: fundingSources.id })
        .from(fundingSources)
        .where(and(eq(fundingSources.id, body.fundingSourceId), eq(fundingSources.groupId, groupId)))
        .get();
      if (!src) {
        return c.json({ success: false, error: 'Sumber dana tidak ditemukan pada grup ini' }, 400);
      }
    }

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
    const storedInitialBalance = shouldRecordTx ? 0 : convertedInitial;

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
          bankName: body.bankName || null,
          accountNumber: body.accountNumber || null,
          currency: body.currency ?? null,
          initialBalance: storedInitialBalance,
          openingOriginalAmount: !shouldRecordTx && isForeignOpening ? sourceAmount : null,
          openingExchangeRate: !shouldRecordTx && isForeignOpening ? rate : null,
          openingDate: !shouldRecordTx && isForeignOpening ? txDate : null,
          openingConversionNote: !shouldRecordTx && isForeignOpening ? openingConversionNote : null,
          isDefault,
        })
        .run();

      if (shouldRecordTx) {
        const txCurrency = accCurrency || baseCurrency;
        tx.insert(transactions)
          .values({
            id: uuidv4(),
            groupId,
            txDate,
            type: 'INCOME',
            description: `Saldo Awal / Dana Masuk - ${body.name}`,
            categoryId: null,
            fundingSourceId: body.fundingSourceId || null,
            accountId: id,
            transferAccountId: null,
            quantity: 1,
            unit: 'Nominal',
            unitPrice: convertedInitial,
            totalPrice: convertedInitial,
            currency: txCurrency,
            exchangeRate: rate,
            originalUnitPrice: isForeignOpening ? sourceAmount : null,
            originalTotalPrice: isForeignOpening ? sourceAmount : null,
            conversionNote: openingConversionNote,
            dataStatus: 'OK',
            approvalStatus: 'APPROVED',
            createdBy: actor.id,
            updatedBy: actor.id,
          })
          .run();
      }
    }, { behavior: 'immediate' });

    if (shouldRecordTx) {
      recalculateGroupAnomalies(groupId, [txDate]);
    }

    if (body.bankName) {
      ensureBankExists(body.bankName);
    }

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
        bankName: body.bankName ?? null,
        currency: body.currency ?? null,
        initialBalance: storedInitialBalance,
        ...(openingConversionNote ? { openingConversionNote } : {}),
        ...(shouldRecordTx ? { openingDate: txDate, recordedIncome: convertedInitial } : {}),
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
    if (isSubGroup(group)) {
      return c.json({ success: false, error: 'Rekening kas dikelola terpusat di Grup Utama' }, 400);
    }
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
    if (body.bankName !== undefined) updates.bankName = body.bankName;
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

    if (body.bankName) {
      ensureBankExists(body.bankName);
    }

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
        bankName: current.bankName,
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
    const group = c.get('group') as FinancialGroup;
    if (isSubGroup(group)) {
      return c.json({ success: false, error: 'Rekening kas dikelola terpusat di Grup Utama' }, 400);
    }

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

    const scopeIds = group.groupType === 'MAIN' ? [groupId, ...getChildSubGroupIds(groupId)] : [groupId];
    const usedTx = db
      .select({ id: transactions.id })
      .from(transactions)
      .where(
        and(
          inArray(transactions.groupId, scopeIds),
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
