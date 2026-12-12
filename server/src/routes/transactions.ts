import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import path from 'node:path';
import { eq, and, desc, sql, gte, lte, isNull, or, like, ne } from 'drizzle-orm';
import { v4 as uuidv4 } from 'uuid';
import { db } from '../db/index.js';
import {
  transactions,
  groupCategories,
  groupPrograms,
  fundingSources,
  cashAccounts,
  groupDocuments,
  users,
  type FinancialGroup,
} from '../db/schema.js';
import { stripHtml } from '../utils/security.js';
import { SUPPORTED_CURRENCIES, normalizeCurrency, roundForCurrency, buildConversionNote } from '../utils/currency.js';
import { authMiddleware } from '../middleware/auth.js';
import { csrfProtection } from '../middleware/csrf.js';
import { requireGroupAccess } from '../middleware/rbac.js';
import { rateLimit, getClientIp } from '../middleware/rate-limit.js';
import { recordAuditLog } from '../services/audit.js';
import { recalculateGroupAnomalies } from '../services/anomaly.js';
import { isPeriodClosed, extractPeriod } from '../services/period-lock.js';
import { getDefaultAccountId } from '../services/accounts.js';
import { saveUploadedReceiptWithMeta, getReceiptAbsolutePath } from '../services/upload.js';
import { ensureDocumentForReceiptPath, syncTransactionReceiptPath } from '../services/documents.js';
import { getTreasuryGroupId, isMainGroup, isSubGroup } from '../services/hierarchy.js';
import fs from 'node:fs';
import type { AppEnv } from '../types/env.js';

export const transactionsRouter = new Hono<AppEnv>();

transactionsRouter.use('*', authMiddleware, csrfProtection);

const receiptUploadRateLimiter = rateLimit({
  storeName: 'receipt-upload',
  max: process.env.NODE_ENV === 'test' ? 1000 : 40,
  windowMs: 15 * 60 * 1000,
  keyGenerator: (c) => c.get('user')?.id || getClientIp(c),
  message: 'Batas unggah lampiran tercapai. Silakan tunggu beberapa saat.',
});

const RECEIPT_FILENAME_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(png|jpg|jpeg|webp|pdf)$/i;

function validateGroupCategory(groupId: string, categoryId: string): boolean {
  const cat = db
    .select({ id: groupCategories.id })
    .from(groupCategories)
    .where(and(eq(groupCategories.id, categoryId), eq(groupCategories.groupId, groupId)))
    .get();
  return Boolean(cat);
}

function validateGroupProgram(groupId: string, programId: string): boolean {
  const prog = db
    .select({ id: groupPrograms.id })
    .from(groupPrograms)
    .where(and(eq(groupPrograms.id, programId), eq(groupPrograms.groupId, groupId)))
    .get();
  return Boolean(prog);
}

function validateGroupFundingSource(groupId: string, fundingSourceId: string): boolean {
  const src = db
    .select({ id: fundingSources.id })
    .from(fundingSources)
    .where(and(eq(fundingSources.id, fundingSourceId), eq(fundingSources.groupId, groupId)))
    .get();
  return Boolean(src);
}

function validateGroupReceiptPath(
  groupId: string,
  receiptPath: string
): { ok: true } | { ok: false; status: 400 | 403; error: string } {
  if (receiptPath !== path.basename(receiptPath) || !RECEIPT_FILENAME_REGEX.test(receiptPath)) {
    return { ok: false, status: 400, error: 'Format nama berkas lampiran tidak valid' };
  }

  const existingDoc = db
    .select({ groupId: groupDocuments.groupId })
    .from(groupDocuments)
    .where(eq(groupDocuments.filePath, receiptPath))
    .get();

  if (existingDoc) {
    if (existingDoc.groupId !== groupId) {
      return { ok: false, status: 403, error: 'Akses ditolak: Berkas lampiran milik grup lain' };
    }
    return { ok: true };
  }

  const otherGroupTx = db
    .select({ id: transactions.id })
    .from(transactions)
    .where(and(eq(transactions.receiptPath, receiptPath), ne(transactions.groupId, groupId)))
    .get();

  if (otherGroupTx) {
    return { ok: false, status: 403, error: 'Akses ditolak: Berkas lampiran milik grup lain' };
  }

  if (!getReceiptAbsolutePath(receiptPath)) {
    return { ok: false, status: 400, error: 'Berkas lampiran tidak ditemukan' };
  }

  return { ok: true };
}

// Transaction creation / update schema
const transactionBaseSchema = z.object({
  txDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Format tanggal harus YYYY-MM-DD'),
  type: z.enum(['EXPENSE', 'INCOME', 'TRANSFER']).default('EXPENSE'),
  expenseKind: z.enum(['REGULAR', 'DEBT_SETTLEMENT']).default('REGULAR'),
  description: z.string().trim().min(1, 'Uraian wajib diisi').max(500, 'Uraian maksimal 500 karakter').transform(stripHtml),
  categoryId: z.string().uuid().nullable().optional(),
  programId: z.string().uuid().nullable().optional(),
  fundingSourceId: z.string().uuid().nullable().optional(),
  accountId: z.string().uuid().nullable().optional(),
  transferAccountId: z.string().uuid().nullable().optional(),
  quantity: z.number().finite().positive('Jumlah harus lebih dari 0').max(1_000_000_000, 'Jumlah maksimal 1 milyar').default(1),
  unit: z.string().trim().min(1, 'Satuan wajib diisi').max(50, 'Satuan maksimal 50 karakter').transform(stripHtml).default('Unit'),
  unitPrice: z.number().finite().min(0, 'Harga satuan tidak boleh negatif').max(100_000_000_000_000, 'Harga satuan melebihi batas sistem').optional(),
  totalPrice: z.number().finite().min(0, 'Total harga tidak boleh negatif').max(100_000_000_000_000, 'Total harga melebihi batas sistem').optional(),
  currency: z.enum(SUPPORTED_CURRENCIES).optional(),
  exchangeRate: z.number().finite().positive('Kurs konversi harus lebih dari 0').max(1_000_000_000, 'Kurs konversi terlalu besar').optional(),
  originalUnitPrice: z.number().finite().min(0, 'Harga satuan asal tidak boleh negatif').max(100_000_000_000_000).nullable().optional(),
  originalTotalPrice: z.number().finite().min(0, 'Total harga asal tidak boleh negatif').max(100_000_000_000_000).nullable().optional(),
  calcMode: z.enum(['FORWARD', 'REVERSE']).default('FORWARD'),
  entryMode: z.enum(['ITEMIZED', 'LUMP_SUM']).optional(),
  verificationNote: z.string().trim().max(500, 'Catatan maksimal 500 karakter').transform(stripHtml).optional(),
  receiptPath: z.string().trim().max(255).nullable().optional(),
});

const transactionInputSchema = transactionBaseSchema.superRefine((data, ctx) => {
  if (data.type === 'TRANSFER') {
    if (!data.accountId) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Rekening asal wajib dipilih', path: ['accountId'] });
    }
    if (!data.transferAccountId) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Rekening tujuan wajib dipilih', path: ['transferAccountId'] });
    }
    if (data.accountId && data.transferAccountId && data.accountId === data.transferAccountId) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Rekening asal dan tujuan harus berbeda', path: ['transferAccountId'] });
    }
    if ((!data.totalPrice || data.totalPrice <= 0) && (!data.originalTotalPrice || data.originalTotalPrice <= 0)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Nominal transfer harus lebih dari 0', path: ['totalPrice'] });
    }
  }
  if (data.expenseKind === 'DEBT_SETTLEMENT') {
    if (data.type !== 'EXPENSE') {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Pelunasan piutang pagu hanya berlaku untuk transaksi keluar',
        path: ['expenseKind'],
      });
    }
    if (!data.programId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Program wajib dipilih untuk pelunasan piutang pagu',
        path: ['programId'],
      });
    }
  }
});

interface ComputeAmountsInput {
  type: 'EXPENSE' | 'INCOME' | 'TRANSFER';
  calcMode: 'FORWARD' | 'REVERSE';
  entryMode?: 'ITEMIZED' | 'LUMP_SUM';
  quantity: number;
  unit: string;
  unitPrice: number;
  totalPrice: number;
  currency?: string | null;
  exchangeRate?: number | null;
  originalUnitPrice?: number | null;
  originalTotalPrice?: number | null;
  groupCurrency: string;
}

type ComputeAmountsResult =
  | {
      ok: true;
      quantity: number;
      unit: string;
      unitPrice: number;
      totalPrice: number;
      currency: string;
      exchangeRate: number;
      originalUnitPrice: number | null;
      originalTotalPrice: number | null;
      conversionNote: string | null;
    }
  | { ok: false; error: string };

function computeTransactionAmounts(input: ComputeAmountsInput): ComputeAmountsResult {
  const baseCurrency = normalizeCurrency(input.groupCurrency);
  const txCurrency = normalizeCurrency(input.currency, baseCurrency);
  const isForeign = txCurrency !== baseCurrency;
  const isLumpSum = input.type !== 'TRANSFER' && (input.entryMode === 'LUMP_SUM' || input.unit === 'Nominal');

  let quantity = isLumpSum ? 1 : input.quantity;
  let unit = isLumpSum ? 'Nominal' : input.unit;

  if (!isForeign) {
    let unitPrice = input.unitPrice || 0;
    let totalPrice = input.totalPrice || 0;
    if (input.type === 'TRANSFER') {
      quantity = 1;
      unit = 'Transfer';
      totalPrice = roundForCurrency(totalPrice, baseCurrency);
      unitPrice = totalPrice;
      if (totalPrice <= 0) {
        return { ok: false, error: 'Nominal transfer harus lebih dari 0' };
      }
    } else if (isLumpSum) {
      totalPrice = roundForCurrency(totalPrice > 0 ? totalPrice : unitPrice, baseCurrency);
      unitPrice = totalPrice;
    } else if (input.calcMode === 'REVERSE' && totalPrice > 0) {
      totalPrice = roundForCurrency(totalPrice, baseCurrency);
      unitPrice = totalPrice / quantity;
    } else {
      totalPrice = roundForCurrency(quantity * unitPrice, baseCurrency);
    }
    return {
      ok: true,
      quantity,
      unit,
      unitPrice,
      totalPrice,
      currency: baseCurrency,
      exchangeRate: 1,
      originalUnitPrice: null,
      originalTotalPrice: null,
      conversionNote: null,
    };
  }

  const rate = Number(input.exchangeRate);
  if (!Number.isFinite(rate) || rate <= 0) {
    return {
      ok: false,
      error: 'Kurs konversi wajib diisi dan lebih dari 0 untuk transaksi mata uang asing',
    };
  }

  let originalUnitPrice = input.originalUnitPrice ?? input.unitPrice ?? 0;
  let originalTotalPrice = input.originalTotalPrice ?? input.totalPrice ?? 0;

  if (input.type === 'TRANSFER') {
    quantity = 1;
    unit = 'Transfer';
    originalTotalPrice = roundForCurrency(originalTotalPrice, txCurrency);
    if (originalTotalPrice <= 0) {
      return { ok: false, error: 'Nominal transfer harus lebih dari 0' };
    }
    originalUnitPrice = originalTotalPrice;
    const totalPrice = roundForCurrency(originalTotalPrice * rate, baseCurrency);
    return {
      ok: true,
      quantity,
      unit,
      unitPrice: totalPrice,
      totalPrice,
      currency: txCurrency,
      exchangeRate: rate,
      originalUnitPrice,
      originalTotalPrice,
      conversionNote: buildConversionNote({
        sourceCurrency: txCurrency,
        targetCurrency: baseCurrency,
        originalTotalPrice,
        exchangeRate: rate,
      }),
    };
  }

  if (isLumpSum) {
    const rawOriginal = originalTotalPrice > 0 ? originalTotalPrice : originalUnitPrice;
    originalTotalPrice = roundForCurrency(rawOriginal, txCurrency);
    originalUnitPrice = originalTotalPrice;
  } else if (input.calcMode === 'REVERSE' && originalTotalPrice > 0) {
    originalTotalPrice = roundForCurrency(originalTotalPrice, txCurrency);
    originalUnitPrice = originalTotalPrice / quantity;
  } else {
    originalTotalPrice = roundForCurrency(quantity * originalUnitPrice, txCurrency);
  }

  const totalPrice = roundForCurrency(originalTotalPrice * rate, baseCurrency);
  const unitPrice = quantity > 0 ? totalPrice / quantity : totalPrice;

  return {
    ok: true,
    quantity,
    unit,
    unitPrice,
    totalPrice,
    currency: txCurrency,
    exchangeRate: rate,
    originalUnitPrice,
    originalTotalPrice,
    conversionNote: buildConversionNote({
      sourceCurrency: txCurrency,
      targetCurrency: baseCurrency,
      originalTotalPrice,
      exchangeRate: rate,
    }),
  };
}

// GET /api/groups/:groupId/transactions - List transactions with push-down SQL filters
transactionsRouter.get('/:groupId/transactions', requireGroupAccess('VIEWER'), async (c) => {
  const groupId = c.req.param('groupId');
  const { categoryId, programId, fundingSourceId, status, type, accountId, approvalStatus, search, startDate, endDate } = c.req.query();

  // Build push-down SQL conditions
  const conditions = [eq(transactions.groupId, groupId)];

  if (categoryId) {
    if (categoryId === 'uncategorized') {
      conditions.push(isNull(transactions.categoryId));
    } else {
      conditions.push(eq(transactions.categoryId, categoryId));
    }
  }

  if (programId) {
    if (programId === 'unassigned') {
      conditions.push(isNull(transactions.programId));
    } else {
      conditions.push(eq(transactions.programId, programId));
    }
  }

  if (fundingSourceId) {
    if (fundingSourceId === 'unassigned') {
      conditions.push(isNull(transactions.fundingSourceId));
    } else {
      conditions.push(eq(transactions.fundingSourceId, fundingSourceId));
    }
  }

  if (status) {
    conditions.push(eq(transactions.dataStatus, status as any));
  }

  if (type) {
    conditions.push(eq(transactions.type, type as any));
  }

  if (accountId) {
    conditions.push(or(eq(transactions.accountId, accountId), eq(transactions.transferAccountId, accountId))!);
  }

  if (approvalStatus) {
    conditions.push(eq(transactions.approvalStatus, approvalStatus as any));
  }

  if (startDate) {
    conditions.push(gte(transactions.txDate, startDate));
  }

  if (endDate) {
    conditions.push(lte(transactions.txDate, endDate));
  }

  if (search) {
    const escapedSearch = search.replace(/[\\%_]/g, '\\$&');
    const kw = `%${escapedSearch}%`;
    conditions.push(
      or(
        sql`${transactions.description} LIKE ${kw} ESCAPE '\\'`,
        sql`${groupCategories.name} LIKE ${kw} ESCAPE '\\'`,
        sql`${groupPrograms.name} LIKE ${kw} ESCAPE '\\'`,
        sql`${fundingSources.name} LIKE ${kw} ESCAPE '\\'`,
        sql`${transactions.verificationNote} LIKE ${kw} ESCAPE '\\'`,
        sql`${users.name} LIKE ${kw} ESCAPE '\\'`
      )!
    );
  }

  const group = c.get('group') as FinancialGroup;
  const treasuryGroupId = getTreasuryGroupId(group);
  const accountsList = db
    .select({ id: cashAccounts.id, name: cashAccounts.name })
    .from(cashAccounts)
    .where(eq(cashAccounts.groupId, treasuryGroupId))
    .all();
  const accountNameMap = new Map(accountsList.map((a) => [a.id, a.name]));

  // Query transactions directly with SQL predicate filtering and indexes
  const rawList = db
    .select({
      id: transactions.id,
      groupId: transactions.groupId,
      txDate: transactions.txDate,
      type: transactions.type,
      expenseKind: transactions.expenseKind,
      description: transactions.description,
      categoryId: transactions.categoryId,
      categoryName: groupCategories.name,
      programId: transactions.programId,
      programName: groupPrograms.name,
      fundingSourceId: transactions.fundingSourceId,
      fundingSourceName: fundingSources.name,
      accountId: transactions.accountId,
      transferAccountId: transactions.transferAccountId,
      quantity: transactions.quantity,
      unit: transactions.unit,
      unitPrice: transactions.unitPrice,
      totalPrice: transactions.totalPrice,
      currency: transactions.currency,
      exchangeRate: transactions.exchangeRate,
      originalUnitPrice: transactions.originalUnitPrice,
      originalTotalPrice: transactions.originalTotalPrice,
      conversionNote: transactions.conversionNote,
      dataStatus: transactions.dataStatus,
      approvalStatus: transactions.approvalStatus,
      approvedBy: transactions.approvedBy,
      approvedAt: transactions.approvedAt,
      approvalNote: transactions.approvalNote,
      verificationNote: transactions.verificationNote,
      verifiedBy: transactions.verifiedBy,
      receiptPath: transactions.receiptPath,
      createdBy: transactions.createdBy,
      creatorName: users.name,
      createdAt: transactions.createdAt,
      updatedAt: transactions.updatedAt,
    })
    .from(transactions)
    .leftJoin(groupCategories, eq(transactions.categoryId, groupCategories.id))
    .leftJoin(groupPrograms, eq(transactions.programId, groupPrograms.id))
    .leftJoin(fundingSources, eq(transactions.fundingSourceId, fundingSources.id))
    .innerJoin(users, eq(transactions.createdBy, users.id))
    .where(and(...conditions))
    .orderBy(desc(transactions.txDate), desc(transactions.createdAt))
    .all();

  const docCounts = db
    .select({
      transactionId: groupDocuments.transactionId,
      count: sql<number>`COUNT(*)`,
    })
    .from(groupDocuments)
    .where(eq(groupDocuments.groupId, groupId))
    .groupBy(groupDocuments.transactionId)
    .all();
  const docCountMap = new Map<string, number>();
  for (const d of docCounts) {
    if (d.transactionId) docCountMap.set(d.transactionId, Number(d.count));
  }

  const transactionsList = rawList.map((t) => ({
    ...t,
    accountName: t.accountId ? accountNameMap.get(t.accountId) || null : null,
    transferAccountName: t.transferAccountId ? accountNameMap.get(t.transferAccountId) || null : null,
    attachmentCount: docCountMap.get(t.id) ?? (t.receiptPath ? 1 : 0),
  }));

  return c.json({
    success: true,
    total: transactionsList.length,
    transactions: transactionsList,
  });
});

// POST /api/groups/:groupId/transactions - Create transaction (EDITOR / GROUP_MANAGER)
transactionsRouter.post(
  '/:groupId/transactions',
  requireGroupAccess('EDITOR'),
  zValidator('json', transactionInputSchema),
  async (c) => {
    const actor = c.get('user');
    const groupId = c.req.param('groupId');
    const group = c.get('group') as FinancialGroup;
    const groupRole = c.get('groupRole');
    const body = c.req.valid('json');

    // Period Lock Guard
    if (isPeriodClosed(groupId, body.txDate)) {
      return c.json(
        { success: false, error: `Periode ${extractPeriod(body.txDate)} sudah ditutup buku` },
        403
      );
    }

    // Hierarchy enforcement:
    // - MAIN group accepts only INCOME & TRANSFER (expenses are recorded in Sub-Groups)
    // - SUB group (with parent) accepts only EXPENSE (inflows & transfers are recorded in Main Group)
    if (isMainGroup(group) && body.type === 'EXPENSE') {
      return c.json(
        { success: false, error: 'Grup Utama hanya menerima Dana Masuk dan Transfer Rekening. Pengeluaran dicatat melalui Sub-Grup.' },
        400
      );
    }
    if (isSubGroup(group) && (body.type === 'INCOME' || body.type === 'TRANSFER')) {
      return c.json(
        { success: false, error: 'Sub-Grup hanya dapat mencatat Pengeluaran. Dana masuk dan transfer dicatat melalui Grup Utama.' },
        400
      );
    }

    const treasuryGroupId = getTreasuryGroupId(group);

    if (body.categoryId && !validateGroupCategory(groupId, body.categoryId)) {
      return c.json({ success: false, error: 'Kategori tidak ditemukan pada grup ini' }, 400);
    }

    if (body.programId && !validateGroupProgram(groupId, body.programId)) {
      return c.json({ success: false, error: 'Program tidak ditemukan pada grup ini' }, 400);
    }

    if (body.fundingSourceId && !validateGroupFundingSource(treasuryGroupId, body.fundingSourceId)) {
      return c.json({ success: false, error: 'Sumber dana tidak ditemukan pada grup ini' }, 400);
    }

    if (body.receiptPath) {
      const receiptCheck = validateGroupReceiptPath(groupId, body.receiptPath);
      if (!receiptCheck.ok) {
        return c.json({ success: false, error: receiptCheck.error }, receiptCheck.status);
      }
    }

    // Account IDOR & default assignment (using treasuryGroupId: Main Group for Sub-Groups)
    let resolvedAccountId: string | null = body.accountId || null;
    let resolvedTransferAccountId: string | null = body.transferAccountId || null;

    if (resolvedAccountId) {
      const acc = db
        .select({ id: cashAccounts.id })
        .from(cashAccounts)
        .where(and(eq(cashAccounts.id, resolvedAccountId), eq(cashAccounts.groupId, treasuryGroupId)))
        .get();
      if (!acc) {
        return c.json({ success: false, error: 'Rekening tidak ditemukan pada grup ini' }, 400);
      }
    } else if (body.type !== 'TRANSFER') {
      resolvedAccountId = getDefaultAccountId(groupId);
    }

    if (body.type === 'TRANSFER') {
      if (resolvedTransferAccountId) {
        const dst = db
          .select({ id: cashAccounts.id })
          .from(cashAccounts)
          .where(and(eq(cashAccounts.id, resolvedTransferAccountId), eq(cashAccounts.groupId, treasuryGroupId)))
          .get();
        if (!dst) {
          return c.json({ success: false, error: 'Rekening tujuan tidak ditemukan pada grup ini' }, 400);
        }
      }
    } else {
      resolvedTransferAccountId = null;
    }

    // Dual-Direction & Multi-Currency Auto-Calculation:
    const computed = computeTransactionAmounts({
      type: body.type,
      calcMode: body.calcMode,
      entryMode: body.entryMode,
      quantity: body.quantity,
      unit: body.unit,
      unitPrice: body.unitPrice || 0,
      totalPrice: body.totalPrice || 0,
      currency: body.currency,
      exchangeRate: body.exchangeRate,
      originalUnitPrice: body.originalUnitPrice,
      originalTotalPrice: body.originalTotalPrice,
      groupCurrency: group.currency || 'IDR',
    });

    if (!computed.ok) {
      return c.json({ success: false, error: computed.error }, 400);
    }

    const {
      quantity,
      unit,
      unitPrice,
      totalPrice,
      currency,
      exchangeRate,
      originalUnitPrice,
      originalTotalPrice,
      conversionNote,
    } = computed;
    const categoryId = body.type === 'TRANSFER' ? null : (body.categoryId || null);
    const expenseKind = body.type === 'EXPENSE' ? (body.expenseKind || 'REGULAR') : 'REGULAR';
    const programId = body.type === 'EXPENSE' ? (body.programId || null) : null;
    const fundingSourceId = body.type === 'TRANSFER' ? null : (body.fundingSourceId || null);

    // Approval status assignment
    const requiresApproval =
      group.approvalEnabled === 1 &&
      groupRole === 'EDITOR' &&
      actor.systemRole !== 'SUPER_ADMIN' &&
      totalPrice >= (group.approvalThreshold || 0);
    const approvalStatus = requiresApproval ? 'PENDING' : 'APPROVED';

    const id = uuidv4();

    db.insert(transactions)
      .values({
        id,
        groupId,
        txDate: body.txDate,
        type: body.type,
        expenseKind,
        description: body.description,
        categoryId,
        programId,
        fundingSourceId,
        accountId: resolvedAccountId,
        transferAccountId: resolvedTransferAccountId,
        quantity,
        unit,
        unitPrice,
        totalPrice,
        currency,
        exchangeRate,
        originalUnitPrice,
        originalTotalPrice,
        conversionNote,
        dataStatus: 'OK',
        approvalStatus,
        verificationNote: body.verificationNote || null,
        receiptPath: body.receiptPath || null,
        createdBy: actor.id,
        updatedBy: actor.id,
      })
      .run();

    // Trigger Anomaly Detection Engine (Targeted Delta for this date)
    recalculateGroupAnomalies(groupId, [body.txDate]);

    if (body.receiptPath) {
      ensureDocumentForReceiptPath({
        groupId,
        transactionId: id,
        receiptPath: body.receiptPath,
        title: body.description,
        uploadedBy: actor.id,
      });
    }

    const inserted = db.select().from(transactions).where(eq(transactions.id, id)).get();

    recordAuditLog({
      groupId,
      actorId: actor.id,
      action: 'CREATE_TRANSACTION',
      entityType: 'TRANSACTION',
      entityId: id,
      newValues: {
        txDate: body.txDate,
        description: body.description,
        totalPrice,
        currency,
        ...(currency !== normalizeCurrency(group.currency)
          ? { exchangeRate, originalTotalPrice, conversionNote }
          : {}),
        categoryId: body.categoryId,
        programId,
        fundingSourceId,
        ...(expenseKind === 'DEBT_SETTLEMENT' ? { expenseKind } : {}),
      },
    });

    return c.json({ success: true, transaction: inserted });
  }
);

// PATCH /api/groups/:groupId/transactions/:txId - Update transaction (EDITOR)
transactionsRouter.patch(
  '/:groupId/transactions/:txId',
  requireGroupAccess('EDITOR'),
  zValidator('json', transactionBaseSchema.partial()),
  async (c) => {
    const actor = c.get('user');
    const groupId = c.req.param('groupId');
    const txId = c.req.param('txId');
    const group = c.get('group') as FinancialGroup;
    const groupRole = c.get('groupRole');
    const body = c.req.valid('json');

    // Strict IDOR Check: query WHERE id = :txId AND group_id = :verifiedGroupId
    const currentTx = db
      .select()
      .from(transactions)
      .where(and(eq(transactions.id, txId), eq(transactions.groupId, groupId)))
      .get();

    if (!currentTx) {
      return c.json({ success: false, error: 'Transaksi tidak ditemukan pada grup ini' }, 404);
    }

    if (
      group.approvalEnabled === 1 &&
      groupRole === 'EDITOR' &&
      actor.systemRole !== 'SUPER_ADMIN' &&
      currentTx.approvalStatus === 'APPROVED' &&
      currentTx.approvedBy !== null
    ) {
      return c.json(
        { success: false, error: 'Transaksi yang sudah disetujui pengelola tidak dapat diubah oleh Editor' },
        403
      );
    }

    // Period Lock Guard (both original date and target date)
    if (isPeriodClosed(groupId, currentTx.txDate)) {
      return c.json(
        { success: false, error: `Periode ${extractPeriod(currentTx.txDate)} sudah ditutup buku` },
        403
      );
    }
    if (body.txDate && isPeriodClosed(groupId, body.txDate)) {
      return c.json(
        { success: false, error: `Periode ${extractPeriod(body.txDate)} sudah ditutup buku` },
        403
      );
    }

    const nextTypeCandidate = (body.type || currentTx.type) as 'EXPENSE' | 'INCOME' | 'TRANSFER';
    if (isMainGroup(group) && nextTypeCandidate === 'EXPENSE') {
      return c.json(
        { success: false, error: 'Grup Utama hanya menerima Dana Masuk dan Transfer Rekening. Pengeluaran dicatat melalui Sub-Grup.' },
        400
      );
    }
    if (isSubGroup(group) && (nextTypeCandidate === 'INCOME' || nextTypeCandidate === 'TRANSFER')) {
      return c.json(
        { success: false, error: 'Sub-Grup hanya dapat mencatat Pengeluaran. Dana masuk dan transfer dicatat melalui Grup Utama.' },
        400
      );
    }

    const treasuryGroupId = getTreasuryGroupId(group);

    if (body.categoryId && !validateGroupCategory(groupId, body.categoryId)) {
      return c.json({ success: false, error: 'Kategori tidak ditemukan pada grup ini' }, 400);
    }

    if (body.programId && !validateGroupProgram(groupId, body.programId)) {
      return c.json({ success: false, error: 'Program tidak ditemukan pada grup ini' }, 400);
    }

    if (body.fundingSourceId && !validateGroupFundingSource(treasuryGroupId, body.fundingSourceId)) {
      return c.json({ success: false, error: 'Sumber dana tidak ditemukan pada grup ini' }, 400);
    }

    if (body.receiptPath) {
      const receiptCheck = validateGroupReceiptPath(groupId, body.receiptPath);
      if (!receiptCheck.ok) {
        return c.json({ success: false, error: receiptCheck.error }, receiptCheck.status);
      }
    }

    if (body.accountId) {
      const acc = db
        .select({ id: cashAccounts.id })
        .from(cashAccounts)
        .where(and(eq(cashAccounts.id, body.accountId), eq(cashAccounts.groupId, treasuryGroupId)))
        .get();
      if (!acc) {
        return c.json({ success: false, error: 'Rekening tidak ditemukan pada grup ini' }, 400);
      }
    }
    if (body.transferAccountId) {
      const dst = db
        .select({ id: cashAccounts.id })
        .from(cashAccounts)
        .where(and(eq(cashAccounts.id, body.transferAccountId), eq(cashAccounts.groupId, treasuryGroupId)))
        .get();
      if (!dst) {
        return c.json({ success: false, error: 'Rekening tujuan tidak ditemukan pada grup ini' }, 400);
      }
    }

    const nextType = (body.type || currentTx.type) as 'EXPENSE' | 'INCOME' | 'TRANSFER';
    const nextExpenseKind =
      nextType === 'EXPENSE'
        ? ((body.expenseKind ?? currentTx.expenseKind ?? 'REGULAR') as 'REGULAR' | 'DEBT_SETTLEMENT')
        : 'REGULAR';
    const nextProgramId =
      nextType === 'EXPENSE'
        ? (body.programId !== undefined ? body.programId : currentTx.programId)
        : null;

    if (nextExpenseKind === 'DEBT_SETTLEMENT' && !nextProgramId) {
      return c.json({ success: false, error: 'Program wajib dipilih untuk pelunasan piutang pagu' }, 400);
    }

    const nextGroupCurrency = normalizeCurrency(group.currency);
    const nextCurrency = normalizeCurrency(body.currency || currentTx.currency, nextGroupCurrency);
    const nextCalcMode = body.calcMode || 'FORWARD';
    const nextQuantity = body.quantity !== undefined ? body.quantity : currentTx.quantity;
    const nextUnit = body.unit || currentTx.unit;
    const nextRate = body.exchangeRate !== undefined ? body.exchangeRate : currentTx.exchangeRate;

    const computed = computeTransactionAmounts({
      type: nextType,
      calcMode: nextCalcMode,
      entryMode: body.entryMode,
      quantity: nextQuantity,
      unit: nextUnit,
      unitPrice: body.unitPrice !== undefined ? body.unitPrice : currentTx.unitPrice,
      totalPrice: body.totalPrice !== undefined ? body.totalPrice : currentTx.totalPrice,
      currency: nextCurrency,
      exchangeRate: nextRate,
      originalUnitPrice:
        body.originalUnitPrice !== undefined
          ? body.originalUnitPrice
          : nextCurrency === currentTx.currency
            ? currentTx.originalUnitPrice
            : body.unitPrice,
      originalTotalPrice:
        body.originalTotalPrice !== undefined
          ? body.originalTotalPrice
          : nextCurrency === currentTx.currency
            ? currentTx.originalTotalPrice
            : body.totalPrice,
      groupCurrency: nextGroupCurrency,
    });

    if (!computed.ok) {
      return c.json({ success: false, error: computed.error }, 400);
    }

    const {
      quantity,
      unitPrice,
      totalPrice,
      currency,
      exchangeRate,
      originalUnitPrice,
      originalTotalPrice,
      conversionNote,
    } = computed;

    const setValues: Record<string, unknown> = {
      updatedBy: actor.id,
      updatedAt: new Date().toISOString(),
      quantity,
      unitPrice,
      totalPrice,
      currency,
      exchangeRate,
      originalUnitPrice,
      originalTotalPrice,
      conversionNote,
    };

    if (body.txDate) setValues.txDate = body.txDate;
    if (body.type) setValues.type = body.type;
    setValues.expenseKind = nextExpenseKind;
    if (body.description) setValues.description = body.description;
    if (body.categoryId !== undefined) setValues.categoryId = nextType === 'TRANSFER' ? null : body.categoryId;
    if (nextType !== 'EXPENSE') {
      setValues.programId = null;
    } else if (body.programId !== undefined) {
      setValues.programId = body.programId;
    }
    if (body.fundingSourceId !== undefined) setValues.fundingSourceId = nextType === 'TRANSFER' ? null : body.fundingSourceId;
    if (body.accountId !== undefined) setValues.accountId = body.accountId;
    if (body.transferAccountId !== undefined) setValues.transferAccountId = nextType === 'TRANSFER' ? body.transferAccountId : null;
    if (body.unit || nextType === 'TRANSFER') setValues.unit = nextType === 'TRANSFER' ? 'Transfer' : computed.unit;
    if (body.verificationNote !== undefined) setValues.verificationNote = body.verificationNote;
    if (body.receiptPath !== undefined) setValues.receiptPath = body.receiptPath;

    if (
      group.approvalEnabled === 1 &&
      groupRole === 'EDITOR' &&
      actor.systemRole !== 'SUPER_ADMIN' &&
      (currentTx.approvalStatus === 'REJECTED' || totalPrice >= (group.approvalThreshold || 0))
    ) {
      setValues.approvalStatus = 'PENDING';
      setValues.approvedBy = null;
      setValues.approvedAt = null;
      setValues.approvalNote = null;
    }

    db.update(transactions)
      .set(setValues)
      .where(and(eq(transactions.id, txId), eq(transactions.groupId, groupId)))
      .run();

    // Re-evaluate group anomalies (Targeted Delta for old and new date)
    recalculateGroupAnomalies(groupId, [currentTx.txDate, body.txDate || currentTx.txDate]);

    const updated = db.select().from(transactions).where(eq(transactions.id, txId)).get();

    recordAuditLog({
      groupId,
      actorId: actor.id,
      action: 'UPDATE_TRANSACTION',
      entityType: 'TRANSACTION',
      entityId: txId,
      oldValues: {
        description: currentTx.description,
        totalPrice: currentTx.totalPrice,
        txDate: currentTx.txDate,
      },
      newValues: setValues,
    });

    return c.json({ success: true, transaction: updated });
  }
);

// DELETE /api/groups/:groupId/transactions/:txId - Delete transaction (EDITOR / GROUP_MANAGER)
transactionsRouter.delete('/:groupId/transactions/:txId', requireGroupAccess('EDITOR'), async (c) => {
  const actor = c.get('user');
  const groupId = c.req.param('groupId');
  const txId = c.req.param('txId');
  const group = c.get('group') as FinancialGroup;
  const groupRole = c.get('groupRole');

  // Strict IDOR Check
  const currentTx = db
    .select()
    .from(transactions)
    .where(and(eq(transactions.id, txId), eq(transactions.groupId, groupId)))
    .get();

  if (!currentTx) {
    return c.json({ success: false, error: 'Transaksi tidak ditemukan pada grup ini' }, 404);
  }

  if (
    group.approvalEnabled === 1 &&
    groupRole === 'EDITOR' &&
    actor.systemRole !== 'SUPER_ADMIN' &&
    currentTx.approvalStatus === 'APPROVED' &&
    currentTx.approvedBy !== null
  ) {
    return c.json(
      { success: false, error: 'Transaksi yang sudah disetujui pengelola tidak dapat dihapus oleh Editor' },
      403
    );
  }

  if (isPeriodClosed(groupId, currentTx.txDate)) {
    return c.json(
      { success: false, error: `Periode ${extractPeriod(currentTx.txDate)} sudah ditutup buku` },
      403
    );
  }

  db.delete(transactions)
    .where(and(eq(transactions.id, txId), eq(transactions.groupId, groupId)))
    .run();

  // Re-evaluate anomalies for remaining group transactions (Targeted Delta for deleted date)
  recalculateGroupAnomalies(groupId, [currentTx.txDate]);

  recordAuditLog({
    groupId,
    actorId: actor.id,
    action: 'DELETE_TRANSACTION',
    entityType: 'TRANSACTION',
    entityId: txId,
    oldValues: {
      description: currentTx.description,
      totalPrice: currentTx.totalPrice,
      txDate: currentTx.txDate,
    },
  });

  return c.json({ success: true, message: 'Transaksi berhasil dihapus' });
});

// POST /api/groups/:groupId/transactions/:txId/verify-duplicate - Confirm not duplicate (GROUP_MANAGER)
transactionsRouter.post(
  '/:groupId/transactions/:txId/verify-duplicate',
  requireGroupAccess('GROUP_MANAGER'),
  zValidator(
    'json',
    z.object({
      note: z.string().trim().min(3, 'Catatan verifikasi wajib diisi (minimal 3 karakter)').transform(stripHtml),
    })
  ),
  async (c) => {
    const actor = c.get('user');
    const groupId = c.req.param('groupId');
    const txId = c.req.param('txId');
    const { note } = c.req.valid('json');

    // Strict IDOR Check
    const targetTx = db
      .select()
      .from(transactions)
      .where(and(eq(transactions.id, txId), eq(transactions.groupId, groupId)))
      .get();

    if (!targetTx) {
      return c.json({ success: false, error: 'Transaksi tidak ditemukan pada grup ini' }, 404);
    }

    if (isPeriodClosed(groupId, targetTx.txDate)) {
      return c.json(
        { success: false, error: `Periode ${extractPeriod(targetTx.txDate)} sudah ditutup buku` },
        403
      );
    }

    db.update(transactions)
      .set({
        dataStatus: 'VERIFIED_DUPLICATE_OK',
        verificationNote: note,
        verifiedBy: actor.id,
        updatedAt: new Date().toISOString(),
      })
      .where(and(eq(transactions.id, txId), eq(transactions.groupId, groupId)))
      .run();

    recordAuditLog({
      groupId,
      actorId: actor.id,
      action: 'VERIFY_DUPLICATE_OK',
      entityType: 'TRANSACTION',
      entityId: txId,
      newValues: { verificationNote: note, verifiedBy: actor.id },
    });

    return c.json({
      success: true,
      message: 'Transaksi berhasil diverifikasi sebagai bukan dobel',
    });
  }
);

// POST /api/groups/:groupId/transactions/:txId/receipt - Upload receipt (EDITOR)
transactionsRouter.post('/:groupId/transactions/:txId/receipt', requireGroupAccess('EDITOR'), receiptUploadRateLimiter, async (c) => {
  const actor = c.get('user');
  const groupId = c.req.param('groupId');
  const txId = c.req.param('txId');

  // Strict IDOR Check
  const targetTx = db
    .select()
    .from(transactions)
    .where(and(eq(transactions.id, txId), eq(transactions.groupId, groupId)))
    .get();

  if (!targetTx) {
    return c.json({ success: false, error: 'Transaksi tidak ditemukan pada grup ini' }, 404);
  }

  if (isPeriodClosed(groupId, targetTx.txDate)) {
    return c.json(
      { success: false, error: `Periode ${extractPeriod(targetTx.txDate)} sudah ditutup buku` },
      403
    );
  }

  const body = await c.req.parseBody();
  const file = body['file'];

  if (!file || typeof file === 'string') {
    return c.json({ success: false, error: 'File nota/lampiran tidak ditemukan' }, 400);
  }

  const rawTitle = typeof body['title'] === 'string' ? stripHtml(body['title']).trim() : '';
  const originalName = (file as File).name ? stripHtml((file as File).name) : null;
  const fallbackTitle = originalName ? originalName.replace(/\.[^.]+$/, '') : targetTx.description;
  const docTitle = (rawTitle || fallbackTitle || targetTx.description || 'Bukti Nota').slice(0, 120);

  const fileBuffer = Buffer.from(await (file as File).arrayBuffer());

  try {
    const saved = await saveUploadedReceiptWithMeta(fileBuffer);
    const savedFilename = saved.filename;
    const docId = uuidv4();

    db.insert(groupDocuments)
      .values({
        id: docId,
        groupId,
        transactionId: txId,
        title: docTitle,
        originalFilename: originalName,
        filePath: savedFilename,
        mimeType: saved.mime,
        fileSize: saved.size,
        uploadedBy: actor.id,
      })
      .run();

    syncTransactionReceiptPath(groupId, txId);

    const createdDoc = db.select().from(groupDocuments).where(eq(groupDocuments.id, docId)).get();

    recordAuditLog({
      groupId,
      actorId: actor.id,
      action: 'UPLOAD_RECEIPT',
      entityType: 'TRANSACTION',
      entityId: txId,
      newValues: { receiptPath: savedFilename, title: docTitle },
    });

    return c.json({
      success: true,
      receiptPath: savedFilename,
      url: `/uploads/${savedFilename}`,
      document: createdDoc,
    });
  } catch (err: any) {
    return c.json({ success: false, error: err.message || 'Gagal mengunggah lampiran' }, 400);
  }
});

// POST /api/groups/:groupId/transactions/:txId/approve - Approve pending transaction (GROUP_MANAGER)
transactionsRouter.post(
  '/:groupId/transactions/:txId/approve',
  requireGroupAccess('GROUP_MANAGER'),
  zValidator(
    'json',
    z
      .object({
        note: z.string().trim().max(300).transform(stripHtml).optional(),
      })
      .optional()
  ),
  async (c) => {
    const actor = c.get('user');
    const groupId = c.req.param('groupId');
    const txId = c.req.param('txId');
    const body = c.req.valid('json');

    const targetTx = db
      .select()
      .from(transactions)
      .where(and(eq(transactions.id, txId), eq(transactions.groupId, groupId)))
      .get();

    if (!targetTx) {
      return c.json({ success: false, error: 'Transaksi tidak ditemukan pada grup ini' }, 404);
    }

    if (isPeriodClosed(groupId, targetTx.txDate)) {
      return c.json(
        { success: false, error: `Periode ${extractPeriod(targetTx.txDate)} sudah ditutup buku` },
        403
      );
    }

    const now = new Date().toISOString();
    db.update(transactions)
      .set({
        approvalStatus: 'APPROVED',
        approvedBy: actor.id,
        approvedAt: now,
        approvalNote: body?.note || null,
        updatedAt: now,
      })
      .where(and(eq(transactions.id, txId), eq(transactions.groupId, groupId)))
      .run();

    recordAuditLog({
      groupId,
      actorId: actor.id,
      action: 'APPROVE_TRANSACTION',
      entityType: 'TRANSACTION',
      entityId: txId,
      newValues: { description: targetTx.description, totalPrice: targetTx.totalPrice, approvalNote: body?.note || null },
    });

    return c.json({ success: true, message: 'Transaksi berhasil disetujui' });
  }
);

// POST /api/groups/:groupId/transactions/:txId/reject - Reject pending transaction (GROUP_MANAGER)
transactionsRouter.post(
  '/:groupId/transactions/:txId/reject',
  requireGroupAccess('GROUP_MANAGER'),
  zValidator(
    'json',
    z.object({
      note: z.string().trim().min(3, 'Alasan penolakan minimal 3 karakter').max(300).transform(stripHtml),
    })
  ),
  async (c) => {
    const actor = c.get('user');
    const groupId = c.req.param('groupId');
    const txId = c.req.param('txId');
    const { note } = c.req.valid('json');

    const targetTx = db
      .select()
      .from(transactions)
      .where(and(eq(transactions.id, txId), eq(transactions.groupId, groupId)))
      .get();

    if (!targetTx) {
      return c.json({ success: false, error: 'Transaksi tidak ditemukan pada grup ini' }, 404);
    }

    if (isPeriodClosed(groupId, targetTx.txDate)) {
      return c.json(
        { success: false, error: `Periode ${extractPeriod(targetTx.txDate)} sudah ditutup buku` },
        403
      );
    }

    const now = new Date().toISOString();
    db.update(transactions)
      .set({
        approvalStatus: 'REJECTED',
        approvedBy: actor.id,
        approvedAt: now,
        approvalNote: note,
        updatedAt: now,
      })
      .where(and(eq(transactions.id, txId), eq(transactions.groupId, groupId)))
      .run();

    recordAuditLog({
      groupId,
      actorId: actor.id,
      action: 'REJECT_TRANSACTION',
      entityType: 'TRANSACTION',
      entityId: txId,
      newValues: { description: targetTx.description, totalPrice: targetTx.totalPrice, approvalNote: note },
    });

    return c.json({ success: true, message: 'Transaksi ditolak' });
  }
);
