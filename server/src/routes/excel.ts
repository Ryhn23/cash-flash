import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { eq, and, ne, inArray } from 'drizzle-orm';
import { db } from '../db/index.js';
import {
  financialGroups,
  groupCategories,
  groupPrograms,
  fundingSources,
  groupUnits,
  cashAccounts,
  groupDocuments,
  appSettings,
  transactions,
  users,
  type FinancialGroup,
} from '../db/schema.js';
import { authMiddleware } from '../middleware/auth.js';
import { csrfProtection } from '../middleware/csrf.js';
import { requireGroupAccess } from '../middleware/rbac.js';
import { rateLimit } from '../middleware/rate-limit.js';
import { stripHtml } from '../utils/security.js';
import { SUPPORTED_CURRENCIES } from '../utils/currency.js';
import { recordAuditLog } from '../services/audit.js';
import { isPeriodClosed, extractPeriod } from '../services/period-lock.js';
import { getGroupAccountBalances } from '../services/accounts.js';
import { getChildSubGroupIds, getTreasuryGroupId, isMainGroup, isSubGroup } from '../services/hierarchy.js';
import {
  generateImportTemplateWorkbook,
  generateSafirExcelWorkbook,
  parseAndValidateExcel,
  commitImportedRows,
  type ExportTransactionData,
} from '../services/excel.js';
import type { AppEnv } from '../types/env.js';

export const excelRouter = new Hono<AppEnv>();

excelRouter.use('*', authMiddleware, csrfProtection);

// Rate limit import: max 10 imports per hour
const importRateLimiter = rateLimit({
  storeName: 'import',
  max: 10,
  windowMs: 60 * 60 * 1000,
  keyGenerator: (c) => {
    const user = c.get('user');
    return user ? user.id : 'unknown';
  },
  message: 'Batas kuota import terlampaui (maksimal 10x per jam). Silakan coba lagi nanti.',
});

function getOrganizationName(): string {
  const row = db
    .select({ value: appSettings.value })
    .from(appSettings)
    .where(eq(appSettings.key, 'organization_name'))
    .get();
  return (row?.value || '').trim();
}

// GET /api/groups/:groupId/import/template - Download dynamic group-tailored Excel import template
excelRouter.get('/:groupId/import/template', requireGroupAccess('EDITOR'), async (c) => {
  const groupId = c.req.param('groupId');
  const group = c.get('group') as FinancialGroup;
  const treasuryGroupId = getTreasuryGroupId(group);

  const categories = db
    .select({ name: groupCategories.name, budgetAllocation: groupCategories.budgetAllocation })
    .from(groupCategories)
    .where(eq(groupCategories.groupId, groupId))
    .all();

  const programs = db
    .select({ name: groupPrograms.name, budgetAllocation: groupPrograms.budgetAllocation })
    .from(groupPrograms)
    .where(eq(groupPrograms.groupId, groupId))
    .all();

  const sources = db
    .select({ name: fundingSources.name, sourceType: fundingSources.sourceType })
    .from(fundingSources)
    .where(eq(fundingSources.groupId, treasuryGroupId))
    .all();

  const accounts = db
    .select({
      name: cashAccounts.name,
      accountType: cashAccounts.accountType,
      isDefault: cashAccounts.isDefault,
    })
    .from(cashAccounts)
    .where(eq(cashAccounts.groupId, treasuryGroupId))
    .all();

  const units = db
    .select({ name: groupUnits.name })
    .from(groupUnits)
    .where(eq(groupUnits.groupId, groupId))
    .all()
    .map((u) => u.name);

  const templateBuffer = await generateImportTemplateWorkbook({
    groupName: group.name,
    groupType: group.groupType,
    hasParent: Boolean(group.parentId),
    currency: group.currency || 'IDR',
    organizationName: getOrganizationName(),
    categories,
    programs,
    fundingSources: sources,
    accounts,
    units,
  });

  const safeFilename = `TEMPLATE_IMPOR_${group.slug.toUpperCase()}.xlsx`;
  c.header('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  c.header('Content-Disposition', `attachment; filename="${safeFilename}"`);
  return c.body(templateBuffer as any);
});

// GET /api/groups/:groupId/export - Download full formatted Excel workbook
excelRouter.get('/:groupId/export', requireGroupAccess('VIEWER'), async (c) => {
  const groupId = c.req.param('groupId');
  const group = c.get('group') as FinancialGroup;
  const main = isMainGroup(group);
  const sub = isSubGroup(group);
  const childSubIds = main ? getChildSubGroupIds(groupId) : [];
  const scopeGroupIds = main ? [groupId, ...childSubIds] : [groupId];
  const treasuryGroupId = getTreasuryGroupId(group);

  // Fetch transactions
  const txList = db
    .select({
      id: transactions.id,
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
      quantity: transactions.quantity,
      unit: transactions.unit,
      unitPrice: transactions.unitPrice,
      totalPrice: transactions.totalPrice,
      currency: transactions.currency,
      exchangeRate: transactions.exchangeRate,
      originalTotalPrice: transactions.originalTotalPrice,
      conversionNote: transactions.conversionNote,
      approvalStatus: transactions.approvalStatus,
      dataStatus: transactions.dataStatus,
      creatorName: users.name,
      verificationNote: transactions.verificationNote,
    })
    .from(transactions)
    .leftJoin(groupCategories, eq(transactions.categoryId, groupCategories.id))
    .leftJoin(groupPrograms, eq(transactions.programId, groupPrograms.id))
    .leftJoin(fundingSources, eq(transactions.fundingSourceId, fundingSources.id))
    .innerJoin(users, eq(transactions.createdBy, users.id))
    .where(
      and(
        inArray(transactions.groupId, scopeGroupIds),
        ne(transactions.approvalStatus, 'REJECTED'),
        ne(transactions.type, 'TRANSFER'),
        ...(sub ? [eq(transactions.type, 'EXPENSE')] : [])
      )
    )
    .orderBy(transactions.txDate, transactions.createdAt)
    .all();

  const programList = db
    .select({ id: groupPrograms.id, name: groupPrograms.name, budgetAllocation: groupPrograms.budgetAllocation })
    .from(groupPrograms)
    .where(inArray(groupPrograms.groupId, scopeGroupIds))
    .all();

  const programSummaries = programList.map((p) => {
    let expenseTotal = 0;
    let settlementTotal = 0;
    for (const tx of txList) {
      if (tx.programId === p.id && tx.type === 'EXPENSE') {
        if (tx.expenseKind === 'DEBT_SETTLEMENT') settlementTotal += tx.totalPrice;
        else expenseTotal += tx.totalPrice;
      }
    }
    return {
      name: p.name,
      budgetAllocation: p.budgetAllocation,
      expenseTotal,
      settlementTotal,
      remainingBudget: p.budgetAllocation - expenseTotal + settlementTotal,
    };
  });
  const catListRaw = db
    .select({
      name: groupCategories.name,
      budgetAllocation: groupCategories.budgetAllocation,
    })
    .from(groupCategories)
    .where(inArray(groupCategories.groupId, scopeGroupIds))
    .all();

  const catListMap = new Map<string, { name: string; budgetAllocation: number }>();
  for (const cItem of catListRaw) {
    const key = cItem.name.trim().toLowerCase();
    if (!catListMap.has(key)) {
      catListMap.set(key, { name: cItem.name, budgetAllocation: cItem.budgetAllocation });
    }
  }
  const catList = Array.from(catListMap.values());

  const accountBalances = sub ? [] : getGroupAccountBalances(groupId);
  const treasuryAccounts = db
    .select({ id: cashAccounts.id, name: cashAccounts.name })
    .from(cashAccounts)
    .where(eq(cashAccounts.groupId, treasuryGroupId))
    .all();
  const accountNameMap = new Map(treasuryAccounts.map((a) => [a.id, a.name]));

  const docs = db
    .select({ transactionId: groupDocuments.transactionId, title: groupDocuments.title })
    .from(groupDocuments)
    .where(inArray(groupDocuments.groupId, scopeGroupIds))
    .all();
  const docTitlesByTx = new Map<string, string[]>();
  for (const d of docs) {
    if (!d.transactionId) continue;
    const arr = docTitlesByTx.get(d.transactionId) || [];
    arr.push(d.title);
    docTitlesByTx.set(d.transactionId, arr);
  }

  const sourceList = db
    .select({ id: fundingSources.id, name: fundingSources.name, sourceType: fundingSources.sourceType })
    .from(fundingSources)
    .where(eq(fundingSources.groupId, treasuryGroupId))
    .all();

  const fundingSourceSummaries = sourceList.map((s) => {
    let inflow = 0;
    let outflow = 0;
    for (const tx of txList) {
      if (tx.fundingSourceId === s.id) {
        if (tx.type === 'INCOME' && !sub) inflow += tx.totalPrice;
        else if (tx.type === 'EXPENSE') outflow += tx.totalPrice;
      }
    }
    return {
      name: s.name,
      sourceType: s.sourceType,
      inflow,
      outflow,
      net: inflow - outflow,
    };
  });

  const exportData: ExportTransactionData[] = txList.map((t) => ({
    id: t.id,
    txDate: t.txDate,
    type: t.type,
    expenseKind: t.expenseKind,
    description: t.description,
    categoryName: t.categoryName || 'Belum dikategorikan',
    programName: t.programName || '-',
    fundingSourceName: t.fundingSourceName || '-',
    accountName: t.accountId ? accountNameMap.get(t.accountId) || '-' : '-',
    quantity: t.quantity,
    unit: t.unit,
    unitPrice: t.unitPrice,
    totalPrice: t.totalPrice,
    currency: t.currency,
    exchangeRate: t.exchangeRate,
    originalTotalPrice: t.originalTotalPrice,
    conversionNote: t.conversionNote,
    approvalStatus: t.approvalStatus,
    dataStatus: t.dataStatus,
    attachments: (docTitlesByTx.get(t.id) || []).join(', '),
    creatorName: t.creatorName,
    verificationNote: t.verificationNote,
  }));

  const excelBuffer = await generateSafirExcelWorkbook(group.name, exportData, catList, {
    currency: group.currency || 'IDR',
    organizationName: getOrganizationName(),
    programs: programSummaries,
    fundingSources: fundingSourceSummaries,
    accounts: sub ? undefined : accountBalances,
  });

  const safeFilename = `TRANSAKSI_${group.slug.toUpperCase()}_${new Date().toISOString().split('T')[0]}.xlsx`;

  c.header('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  c.header('Content-Disposition', `attachment; filename="${safeFilename}"`);

  return c.body(excelBuffer as any);
});

// POST /api/groups/:groupId/import/preview - Dry-run validation report
excelRouter.post(
  '/:groupId/import/preview',
  requireGroupAccess('EDITOR'),
  importRateLimiter,
  async (c) => {
    const groupId = c.req.param('groupId');
    const group = c.get('group') as FinancialGroup;
    const body = await c.req.parseBody();
    const file = body['file'];

    if (!file || typeof file === 'string') {
      return c.json({ success: false, error: 'Berkas Excel (.xlsx / .csv) tidak ditemukan' }, 400);
    }

    const fileBuffer = Buffer.from(await (file as File).arrayBuffer());

    const treasuryGroupId = getTreasuryGroupId(group);

    const categories = db
      .select({ id: groupCategories.id, name: groupCategories.name })
      .from(groupCategories)
      .where(eq(groupCategories.groupId, groupId))
      .all();

    const accounts = db
      .select({ id: cashAccounts.id, name: cashAccounts.name, isDefault: cashAccounts.isDefault })
      .from(cashAccounts)
      .where(eq(cashAccounts.groupId, treasuryGroupId))
      .all();

    try {
      const report = await parseAndValidateExcel(fileBuffer, groupId, categories, accounts, group.currency || 'IDR', {
        groupType: group.groupType,
        parentId: group.parentId,
      });
      return c.json({ success: true, report });
    } catch (err: any) {
      return c.json({ success: false, error: err.message || 'Gagal memproses berkas Excel' }, 400);
    }
  }
);

// POST /api/groups/:groupId/import/commit - Batch commit valid rows
excelRouter.post(
  '/:groupId/import/commit',
  requireGroupAccess('EDITOR'),
  importRateLimiter,
  zValidator(
    'json',
    z.object({
      autoCreateCategories: z.boolean().optional(),
      rows: z
        .array(
          z.object({
            txDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Format tanggal harus YYYY-MM-DD'),
            description: z.string().trim().min(1).max(500).transform(stripHtml),
            categoryId: z.string().uuid().nullable().optional(),
            categoryName: z.string().trim().max(80).transform(stripHtml).nullable().optional(),
            programId: z.string().uuid().nullable().optional(),
            fundingSourceId: z.string().uuid().nullable().optional(),
            accountId: z.string().uuid().nullable().optional(),
            quantity: z.number().finite().positive().max(1_000_000_000),
            unit: z.string().trim().min(1).max(50).transform(stripHtml),
            unitPrice: z.number().finite().min(0).max(100_000_000_000_000),
            totalPrice: z.number().finite().min(0).max(100_000_000_000_000),
            currency: z.enum(SUPPORTED_CURRENCIES).optional(),
            exchangeRate: z.number().finite().positive().optional(),
            originalUnitPrice: z.number().finite().min(0).nullable().optional(),
            originalTotalPrice: z.number().finite().min(0).nullable().optional(),
            type: z.enum(['EXPENSE', 'INCOME']).default('EXPENSE'),
            expenseKind: z.enum(['REGULAR', 'DEBT_SETTLEMENT']).optional().default('REGULAR'),
            note: z.string().trim().max(500).transform(stripHtml).optional(),
          })
        )
        .min(1, 'Tidak ada baris yang valid untuk diimpor')
        .max(500, 'Maksimal 500 baris per sekali impor'),
    })
  ),
  async (c) => {
    const actor = c.get('user');
    const groupId = c.req.param('groupId');
    const group = c.get('group') as FinancialGroup;
    const groupRole = c.get('groupRole');
    const { rows, autoCreateCategories } = c.req.valid('json');

    const validCategoryIds = new Set(
      db
        .select({ id: groupCategories.id })
        .from(groupCategories)
        .where(eq(groupCategories.groupId, groupId))
        .all()
        .map((cat) => cat.id)
    );

    const treasuryGroupId = getTreasuryGroupId(group);
    const main = isMainGroup(group);
    const sub = isSubGroup(group);

    const validAccountIds = new Set(
      db
        .select({ id: cashAccounts.id })
        .from(cashAccounts)
        .where(eq(cashAccounts.groupId, treasuryGroupId))
        .all()
        .map((acc) => acc.id)
    );

    const validProgramIds = new Set(
      db
        .select({ id: groupPrograms.id })
        .from(groupPrograms)
        .where(eq(groupPrograms.groupId, groupId))
        .all()
        .map((p) => p.id)
    );

    const validFundingSourceIds = new Set(
      db
        .select({ id: fundingSources.id })
        .from(fundingSources)
        .where(eq(fundingSources.groupId, treasuryGroupId))
        .all()
        .map((f) => f.id)
    );

    for (const r of rows) {
      if (main && r.type === 'EXPENSE') {
        return c.json({ success: false, error: 'Grup Utama hanya menerima Pemasukan. Pengeluaran dicatat melalui Sub-Grup.' }, 400);
      }
      if (sub && r.type === 'INCOME') {
        return c.json({ success: false, error: 'Sub-Grup hanya menerima Pengeluaran / Pelunasan Piutang. Pemasukan dicatat melalui Grup Utama.' }, 400);
      }
      if (r.categoryId && !validCategoryIds.has(r.categoryId)) {
        return c.json({ success: false, error: 'Kategori tidak ditemukan pada grup ini' }, 400);
      }
      if (r.programId && !validProgramIds.has(r.programId)) {
        return c.json({ success: false, error: 'Program tidak ditemukan pada grup ini' }, 400);
      }
      if (r.fundingSourceId && !validFundingSourceIds.has(r.fundingSourceId)) {
        return c.json({ success: false, error: 'Sumber dana tidak ditemukan pada grup ini' }, 400);
      }
      if (r.accountId && !validAccountIds.has(r.accountId)) {
        return c.json({ success: false, error: 'Rekening tidak ditemukan pada grup ini' }, 400);
      }
      if (r.expenseKind === 'DEBT_SETTLEMENT') {
        if (r.type !== 'EXPENSE') {
          return c.json({ success: false, error: 'Pelunasan piutang hanya berlaku untuk transaksi keluar' }, 400);
        }
        if (!r.programId) {
          return c.json({ success: false, error: 'Program wajib dipilih untuk pelunasan piutang' }, 400);
        }
      }
      if (isPeriodClosed(groupId, r.txDate)) {
        return c.json(
          { success: false, error: `Periode ${extractPeriod(r.txDate)} sudah ditutup buku` },
          403
        );
      }
    }

    const isEditorRequiringApproval =
      group.approvalEnabled === 1 && groupRole === 'EDITOR' && actor.systemRole !== 'SUPER_ADMIN';
    const canAutoCreateCats =
      Boolean(autoCreateCategories) &&
      (groupRole === 'GROUP_MANAGER' || actor.systemRole === 'SUPER_ADMIN');

    const insertedCount = await commitImportedRows(groupId, actor.id, rows as any, {
      approvalEnabled: group.approvalEnabled,
      approvalThreshold: group.approvalThreshold,
      isEditorRequiringApproval,
      autoCreateCategories: canAutoCreateCats,
      groupCurrency: group.currency || 'IDR',
    });

    recordAuditLog({
      groupId,
      actorId: actor.id,
      action: 'IMPORT_EXCEL_TRANSACTIONS',
      entityType: 'TRANSACTION_BATCH',
      entityId: groupId,
      newValues: { rowCount: insertedCount },
    });

    return c.json({
      success: true,
      message: `Berhasil mengimpor ${insertedCount} transaksi`,
      insertedCount,
    });
  }
);
