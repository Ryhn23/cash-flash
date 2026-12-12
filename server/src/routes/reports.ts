import { Hono } from 'hono';
import { eq, and, ne, desc, inArray } from 'drizzle-orm';
import { db } from '../db/index.js';
import {
  cashAccounts,
  closedPeriods,
  groupCategories,
  groupPrograms,
  fundingSources,
  groupDocuments,
  transactions,
  appSettings,
  type FinancialGroup,
} from '../db/schema.js';
import { authMiddleware } from '../middleware/auth.js';
import { requireGroupAccess } from '../middleware/rbac.js';
import { generateMonthlyReportExcelWorkbook } from '../services/excel.js';
import { getChildSubGroups, getTreasuryGroupId, isMainGroup, isSubGroup } from '../services/hierarchy.js';
import type { AppEnv } from '../types/env.js';

export const reportsRouter = new Hono<AppEnv>();

reportsRouter.use('*', authMiddleware);

const MONTH_REGEX = /^\d{4}-\d{2}$/;

function shiftMonth(ym: string, delta: number): string {
  const [yStr, mStr] = ym.split('-');
  const d = new Date(Number(yStr), Number(mStr) - 1 + delta, 1);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

function pctChange(curr: number, prev: number): number | null {
  if (prev === 0 && curr === 0) return 0;
  if (prev === 0) return null;
  return Number((((curr - prev) / prev) * 100).toFixed(1));
}

function buildMonthlyReportData(groupId: string, group: FinancialGroup, rawMonth?: string) {
  const main = isMainGroup(group);
  const sub = isSubGroup(group);
  const childSubs = main ? getChildSubGroups(groupId) : [];
  const childSubIds = childSubs.map((s) => s.id);
  const scopeGroupIds = main ? [groupId, ...childSubIds] : [groupId];
  const treasuryGroupId = getTreasuryGroupId(group);

  let period = rawMonth && MONTH_REGEX.test(rawMonth) ? rawMonth : '';
  if (!period) {
    const latestTx = db
      .select({ txDate: transactions.txDate })
      .from(transactions)
      .where(inArray(transactions.groupId, scopeGroupIds))
      .orderBy(desc(transactions.txDate))
      .get();
    if (latestTx && latestTx.txDate.length >= 7) {
      period = latestTx.txDate.slice(0, 7);
    } else {
      const now = new Date();
      period = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    }
  }

  const prevPeriod = shiftMonth(period, -1);

  const lockScopeIds = sub && group.parentId ? [groupId, group.parentId] : [groupId];
  const isClosedRow = db
    .select({ id: closedPeriods.id })
    .from(closedPeriods)
    .where(and(inArray(closedPeriods.groupId, lockScopeIds), eq(closedPeriods.period, period)))
    .get();

  const allTxs = db
    .select({
      id: transactions.id,
      groupId: transactions.groupId,
      txDate: transactions.txDate,
      type: transactions.type,
      expenseKind: transactions.expenseKind,
      description: transactions.description,
      categoryId: transactions.categoryId,
      programId: transactions.programId,
      fundingSourceId: transactions.fundingSourceId,
      accountId: transactions.accountId,
      transferAccountId: transactions.transferAccountId,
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
      verificationNote: transactions.verificationNote,
    })
    .from(transactions)
    .where(
      and(
        inArray(transactions.groupId, scopeGroupIds),
        ne(transactions.approvalStatus, 'REJECTED'),
        ...(sub ? [eq(transactions.type, 'EXPENSE')] : [])
      )
    )
    .all();

  const categories = db
    .select()
    .from(groupCategories)
    .where(inArray(groupCategories.groupId, scopeGroupIds))
    .all();
  const catMap = new Map(categories.map((cat) => [cat.id, cat.name]));

  const programs = db
    .select()
    .from(groupPrograms)
    .where(inArray(groupPrograms.groupId, scopeGroupIds))
    .all();
  const progMap = new Map(programs.map((p) => [p.id, p.name]));

  const sources = db
    .select()
    .from(fundingSources)
    .where(eq(fundingSources.groupId, treasuryGroupId))
    .all();
  const srcMap = new Map(sources.map((s) => [s.id, s.name]));

  const accounts = db
    .select()
    .from(cashAccounts)
    .where(eq(cashAccounts.groupId, treasuryGroupId))
    .all();
  const accMap = new Map(accounts.map((a) => [a.id, a.name]));

  const current = {
    totalExpense: 0,
    totalIncome: 0,
    netCashflow: 0,
    totalTransfer: 0,
    txCount: 0,
    pendingCount: 0,
  };
  const previous = {
    totalExpense: 0,
    totalIncome: 0,
    netCashflow: 0,
    txCount: 0,
  };

  const trendMonths = Array.from({ length: 6 }, (_, i) => shiftMonth(period, i - 5));
  const trendMap = new Map<string, { expense: number; income: number }>();
  for (const m of trendMonths) {
    trendMap.set(m, { expense: 0, income: 0 });
  }

  const currProgExpenseMap = new Map<string, number>();
  const currProgSettlementMap = new Map<string, number>();
  const prevProgExpenseMap = new Map<string, number>();
  const currFundMap = new Map<string, { inflow: number; outflow: number; txCount: number }>();

  const accStats = new Map<
    string,
    {
      openingBalance: number;
      inflow: number;
      outflow: number;
      transferIn: number;
      transferOut: number;
    }
  >();
  for (const acc of accounts) {
    accStats.set(acc.id, {
      openingBalance: acc.initialBalance,
      inflow: 0,
      outflow: 0,
      transferIn: 0,
      transferOut: 0,
    });
  }

  const periodStartDate = `${period}-01`;
  const currPeriodExpenseTxs: typeof allTxs = [];
  const currPeriodAllTxs: typeof allTxs = [];

  const currSubExpenseMap = new Map<string, number>();
  const prevSubExpenseMap = new Map<string, number>();

  for (const tx of allTxs) {
    const txMonth = tx.txDate.slice(0, 7);

    if (trendMap.has(txMonth)) {
      const tBucket = trendMap.get(txMonth)!;
      if (tx.type === 'EXPENSE') tBucket.expense += tx.totalPrice;
      else if (tx.type === 'INCOME' && !sub) tBucket.income += tx.totalPrice;
    }

    if (txMonth === period) {
      currPeriodAllTxs.push(tx);
      current.txCount += 1;
      if (tx.approvalStatus === 'PENDING') current.pendingCount += 1;
      if (tx.type === 'EXPENSE') {
        current.totalExpense += tx.totalPrice;
        currPeriodExpenseTxs.push(tx);
        if (main) {
          currSubExpenseMap.set(tx.groupId, (currSubExpenseMap.get(tx.groupId) || 0) + tx.totalPrice);
        }
        const progKey = tx.programId || '__UNASSIGNED__';
        if (tx.expenseKind === 'DEBT_SETTLEMENT' && tx.programId) {
          currProgSettlementMap.set(
            tx.programId,
            (currProgSettlementMap.get(tx.programId) || 0) + tx.totalPrice
          );
        } else {
          currProgExpenseMap.set(progKey, (currProgExpenseMap.get(progKey) || 0) + tx.totalPrice);
        }
      } else if (tx.type === 'INCOME' && !sub) {
        current.totalIncome += tx.totalPrice;
      } else if (tx.type === 'TRANSFER' && !sub) {
        current.totalTransfer += tx.totalPrice;
      }

      if (tx.type !== 'TRANSFER' && tx.fundingSourceId) {
        const fb = currFundMap.get(tx.fundingSourceId) || { inflow: 0, outflow: 0, txCount: 0 };
        fb.txCount += 1;
        if (tx.type === 'INCOME' && !sub) fb.inflow += tx.totalPrice;
        else if (tx.type === 'EXPENSE') fb.outflow += tx.totalPrice;
        currFundMap.set(tx.fundingSourceId, fb);
      }
    } else if (txMonth === prevPeriod) {
      previous.txCount += 1;
      if (tx.type === 'EXPENSE') {
        previous.totalExpense += tx.totalPrice;
        if (main) {
          prevSubExpenseMap.set(tx.groupId, (prevSubExpenseMap.get(tx.groupId) || 0) + tx.totalPrice);
        }
        if (tx.expenseKind !== 'DEBT_SETTLEMENT') {
          const progKey = tx.programId || '__UNASSIGNED__';
          prevProgExpenseMap.set(progKey, (prevProgExpenseMap.get(progKey) || 0) + tx.totalPrice);
        }
      } else if (tx.type === 'INCOME' && !sub) {
        previous.totalIncome += tx.totalPrice;
      }
    }

    if (tx.txDate < periodStartDate) {
      if (tx.type === 'INCOME' && tx.accountId && accStats.has(tx.accountId)) {
        accStats.get(tx.accountId)!.openingBalance += tx.totalPrice;
      } else if (tx.type === 'EXPENSE' && tx.accountId && accStats.has(tx.accountId)) {
        accStats.get(tx.accountId)!.openingBalance -= tx.totalPrice;
      } else if (tx.type === 'TRANSFER') {
        if (tx.accountId && accStats.has(tx.accountId)) {
          accStats.get(tx.accountId)!.openingBalance -= tx.totalPrice;
        }
        if (tx.transferAccountId && accStats.has(tx.transferAccountId)) {
          accStats.get(tx.transferAccountId)!.openingBalance += tx.totalPrice;
        }
      }
    } else if (txMonth === period) {
      if (tx.type === 'INCOME' && tx.accountId && accStats.has(tx.accountId)) {
        accStats.get(tx.accountId)!.inflow += tx.totalPrice;
      } else if (tx.type === 'EXPENSE' && tx.accountId && accStats.has(tx.accountId)) {
        accStats.get(tx.accountId)!.outflow += tx.totalPrice;
      } else if (tx.type === 'TRANSFER') {
        if (tx.accountId && accStats.has(tx.accountId)) {
          accStats.get(tx.accountId)!.transferOut += tx.totalPrice;
        }
        if (tx.transferAccountId && accStats.has(tx.transferAccountId)) {
          accStats.get(tx.transferAccountId)!.transferIn += tx.totalPrice;
        }
      }
    }
  }

  current.netCashflow = current.totalIncome - current.totalExpense;
  previous.netCashflow = previous.totalIncome - previous.totalExpense;

  const delta = {
    expenseDiff: current.totalExpense - previous.totalExpense,
    expensePct: pctChange(current.totalExpense, previous.totalExpense),
    incomeDiff: current.totalIncome - previous.totalIncome,
    incomePct: pctChange(current.totalIncome, previous.totalIncome),
    netDiff: current.netCashflow - previous.netCashflow,
  };

  const budgetVsActual = main
    ? childSubs.map((sg) => {
        const actual = currSubExpenseMap.get(sg.id) || 0;
        const prevActual = prevSubExpenseMap.get(sg.id) || 0;
        const sgProgramBudget = programs
          .filter((p) => p.groupId === sg.id)
          .reduce((s, p) => s + (p.budgetAllocation || 0), 0);
        const effectiveCap = sg.budgetLimit > 0 ? sg.budgetLimit : sgProgramBudget;
        const variance = effectiveCap - actual;
        const utilizationPct =
          effectiveCap > 0 ? Number(((actual / effectiveCap) * 100).toFixed(1)) : 0;
        return {
          id: sg.id as string | null,
          name: sg.name,
          budgetAllocation: effectiveCap,
          actual,
          settlementTotal: 0,
          prevActual,
          variance,
          utilizationPct,
          momPct: pctChange(actual, prevActual),
        };
      })
    : programs.map((prog) => {
        const actual = currProgExpenseMap.get(prog.id) || 0;
        const settlementTotal = currProgSettlementMap.get(prog.id) || 0;
        const prevActual = prevProgExpenseMap.get(prog.id) || 0;
        const variance = prog.budgetAllocation - actual + settlementTotal;
        const netSpent = Math.max(0, actual - settlementTotal);
        const utilizationPct =
          prog.budgetAllocation > 0 ? Number(((netSpent / prog.budgetAllocation) * 100).toFixed(1)) : 0;
        return {
          id: prog.id as string | null,
          name: prog.name,
          budgetAllocation: prog.budgetAllocation,
          actual,
          settlementTotal,
          prevActual,
          variance,
          utilizationPct,
          momPct: pctChange(actual, prevActual),
        };
      });

  if (!main) {
    const uncatActual = currProgExpenseMap.get('__UNASSIGNED__') || 0;
    const uncatPrev = prevProgExpenseMap.get('__UNASSIGNED__') || 0;
    if (uncatActual > 0 || uncatPrev > 0 || budgetVsActual.length === 0) {
      budgetVsActual.push({
        id: null,
        name: 'Tanpa Program',
        budgetAllocation: 0,
        actual: uncatActual,
        settlementTotal: 0,
        prevActual: uncatPrev,
        variance: -uncatActual,
        utilizationPct: 0,
        momPct: pctChange(uncatActual, uncatPrev),
      });
    }
  }

  const fundingSourceSummary = sources.map((s) => {
    const fb = currFundMap.get(s.id) || { inflow: 0, outflow: 0, txCount: 0 };
    return {
      id: s.id,
      name: s.name,
      sourceType: s.sourceType,
      inflow: sub ? 0 : fb.inflow,
      outflow: fb.outflow,
      netFlow: (sub ? 0 : fb.inflow) - fb.outflow,
      txCount: fb.txCount,
    };
  });

  const accountCashflow = sub
    ? []
    : accounts.map((acc) => {
        const s = accStats.get(acc.id)!;
        const closingBalance = s.openingBalance + s.inflow + s.transferIn - s.outflow - s.transferOut;
        return {
          id: acc.id,
          name: acc.name,
          accountType: acc.accountType,
          bankName: acc.bankName,
          accountNumber: acc.accountNumber,
          openingBalance: s.openingBalance,
          openingConversionNote: acc.openingConversionNote,
          inflow: s.inflow,
          outflow: s.outflow,
          transferIn: s.transferIn,
          transferOut: s.transferOut,
          closingBalance,
        };
      });

  const monthlyTrend = trendMonths.map((m) => {
    const b = trendMap.get(m)!;
    return {
      period: m,
      expense: b.expense,
      income: b.income,
      net: b.income - b.expense,
    };
  });

  const topExpenses = currPeriodExpenseTxs
    .sort((a, b) => b.totalPrice - a.totalPrice)
    .slice(0, 500)
    .map((tx) => ({
      id: tx.id,
      txDate: tx.txDate,
      description: tx.description,
      categoryName: tx.categoryId ? catMap.get(tx.categoryId) || 'Lainnya' : 'Belum dikategorikan',
      programName: tx.programId ? progMap.get(tx.programId) || null : null,
      fundingSourceName: tx.fundingSourceId ? srcMap.get(tx.fundingSourceId) || null : null,
      totalPrice: tx.totalPrice,
      currency: tx.currency,
      exchangeRate: tx.exchangeRate,
      originalTotalPrice: tx.originalTotalPrice,
      conversionNote: tx.conversionNote,
      dataStatus: tx.dataStatus,
    }));

  return {
    report: {
      groupType: group.groupType,
      parentId: group.parentId,
      hideCashBalance: sub,
      period,
      prevPeriod,
      isClosed: !!isClosedRow,
      groupName: group.name,
      currency: group.currency || 'IDR',
      budgetLimit: group.budgetLimit,
      generatedAt: new Date().toISOString(),
      current,
      previous,
      delta,
      budgetVsActual,
      fundingSourceSummary,
      accountCashflow,
      monthlyTrend,
      topExpenses,
    },
    currPeriodAllTxs,
    catMap,
    progMap,
    srcMap,
    accMap,
  };
}

// GET /api/groups/:groupId/reports?month=YYYY-MM
reportsRouter.get('/:groupId/reports', requireGroupAccess('VIEWER'), async (c) => {
  const groupId = c.req.param('groupId');
  const group = c.get('group') as FinancialGroup;
  const rawMonth = c.req.query('month');
  const { report } = buildMonthlyReportData(groupId, group, rawMonth);
  return c.json({ success: true, ...report });
});

// GET /api/groups/:groupId/reports/export?month=YYYY-MM
reportsRouter.get('/:groupId/reports/export', requireGroupAccess('VIEWER'), async (c) => {
  const groupId = c.req.param('groupId');
  const group = c.get('group') as FinancialGroup;
  const rawMonth = c.req.query('month');

  const { report, currPeriodAllTxs, catMap, progMap, srcMap, accMap } = buildMonthlyReportData(groupId, group, rawMonth);

  const docsScopeIds = group.groupType === 'MAIN' ? [groupId, ...getChildSubGroups(groupId).map((s) => s.id)] : [groupId];
  const docs = db
    .select({
      transactionId: groupDocuments.transactionId,
      title: groupDocuments.title,
    })
    .from(groupDocuments)
    .where(inArray(groupDocuments.groupId, docsScopeIds))
    .all();

  const docTitlesByTx = new Map<string, string[]>();
  for (const d of docs) {
    if (!d.transactionId) continue;
    const arr = docTitlesByTx.get(d.transactionId) || [];
    arr.push(d.title);
    docTitlesByTx.set(d.transactionId, arr);
  }

  const txRows = currPeriodAllTxs
    .sort((a, b) => a.txDate.localeCompare(b.txDate))
    .map((tx) => ({
      txDate: tx.txDate,
      type: tx.type,
      expenseKind: tx.expenseKind,
      description: tx.description,
      categoryName: tx.categoryId ? catMap.get(tx.categoryId) || 'Lainnya' : tx.type === 'TRANSFER' ? '-' : 'Belum dikategorikan',
      programName: tx.programId ? progMap.get(tx.programId) || '-' : '-',
      fundingSourceName: tx.fundingSourceId ? srcMap.get(tx.fundingSourceId) || '-' : '-',
      accountName:
        tx.type === 'TRANSFER'
          ? `${accMap.get(tx.accountId || '') || '-'} -> ${accMap.get(tx.transferAccountId || '') || '-'}`
          : accMap.get(tx.accountId || '') || '-',
      quantity: tx.quantity,
      unit: tx.unit,
      unitPrice: tx.unitPrice,
      totalPrice: tx.totalPrice,
      currency: tx.currency,
      exchangeRate: tx.exchangeRate,
      originalTotalPrice: tx.originalTotalPrice,
      conversionNote: tx.conversionNote,
      attachments: (docTitlesByTx.get(tx.id) || []).join(', '),
      verificationNote: tx.verificationNote,
    }));

  const orgName = (
    db.select({ value: appSettings.value }).from(appSettings).where(eq(appSettings.key, 'organization_name')).get()?.value || ''
  ).trim();
  const excelBuffer = await generateMonthlyReportExcelWorkbook(report, txRows, orgName);
  const safeFilename = `LAPORAN_${group.slug.toUpperCase()}_${report.period}.xlsx`;

  c.header('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  c.header('Content-Disposition', `attachment; filename="${safeFilename}"`);
  return c.body(excelBuffer as any);
});
