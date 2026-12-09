import { Hono } from 'hono';
import { eq, and, ne, desc } from 'drizzle-orm';
import { db } from '../db/index.js';
import {
  cashAccounts,
  closedPeriods,
  groupCategories,
  transactions,
  type FinancialGroup,
} from '../db/schema.js';
import { authMiddleware } from '../middleware/auth.js';
import { requireGroupAccess } from '../middleware/rbac.js';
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

// GET /api/groups/:groupId/reports?month=YYYY-MM
reportsRouter.get('/:groupId/reports', requireGroupAccess('VIEWER'), async (c) => {
  const groupId = c.req.param('groupId');
  const group = c.get('group') as FinancialGroup;
  const rawMonth = c.req.query('month');

  let period = rawMonth && MONTH_REGEX.test(rawMonth) ? rawMonth : '';
  if (!period) {
    const latestTx = db
      .select({ txDate: transactions.txDate })
      .from(transactions)
      .where(eq(transactions.groupId, groupId))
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

  const isClosedRow = db
    .select({ id: closedPeriods.id })
    .from(closedPeriods)
    .where(and(eq(closedPeriods.groupId, groupId), eq(closedPeriods.period, period)))
    .get();

  const allTxs = db
    .select({
      id: transactions.id,
      txDate: transactions.txDate,
      type: transactions.type,
      description: transactions.description,
      categoryId: transactions.categoryId,
      accountId: transactions.accountId,
      transferAccountId: transactions.transferAccountId,
      totalPrice: transactions.totalPrice,
      approvalStatus: transactions.approvalStatus,
      dataStatus: transactions.dataStatus,
    })
    .from(transactions)
    .where(and(eq(transactions.groupId, groupId), ne(transactions.approvalStatus, 'REJECTED')))
    .all();

  const categories = db
    .select()
    .from(groupCategories)
    .where(eq(groupCategories.groupId, groupId))
    .all();
  const catMap = new Map(categories.map((cat) => [cat.id, cat.name]));

  const accounts = db
    .select()
    .from(cashAccounts)
    .where(eq(cashAccounts.groupId, groupId))
    .all();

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

  // 6-month trend buckets
  const trendMonths = Array.from({ length: 6 }, (_, i) => shiftMonth(period, i - 5));
  const trendMap = new Map<string, { expense: number; income: number }>();
  for (const m of trendMonths) {
    trendMap.set(m, { expense: 0, income: 0 });
  }

  // Category actuals for period and prevPeriod
  const currCatMap = new Map<string, number>();
  const prevCatMap = new Map<string, number>();

  // Account opening + period movements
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

  for (const tx of allTxs) {
    const txMonth = tx.txDate.slice(0, 7);

    // Trend
    if (trendMap.has(txMonth)) {
      const tBucket = trendMap.get(txMonth)!;
      if (tx.type === 'EXPENSE') tBucket.expense += tx.totalPrice;
      else if (tx.type === 'INCOME') tBucket.income += tx.totalPrice;
    }

    // Current month metrics
    if (txMonth === period) {
      current.txCount += 1;
      if (tx.approvalStatus === 'PENDING') current.pendingCount += 1;
      if (tx.type === 'EXPENSE') {
        current.totalExpense += tx.totalPrice;
        currPeriodExpenseTxs.push(tx);
        const catKey = tx.categoryId || '__UNCATEGORIZED__';
        currCatMap.set(catKey, (currCatMap.get(catKey) || 0) + tx.totalPrice);
      } else if (tx.type === 'INCOME') {
        current.totalIncome += tx.totalPrice;
      } else if (tx.type === 'TRANSFER') {
        current.totalTransfer += tx.totalPrice;
      }
    } else if (txMonth === prevPeriod) {
      previous.txCount += 1;
      if (tx.type === 'EXPENSE') {
        previous.totalExpense += tx.totalPrice;
        const catKey = tx.categoryId || '__UNCATEGORIZED__';
        prevCatMap.set(catKey, (prevCatMap.get(catKey) || 0) + tx.totalPrice);
      } else if (tx.type === 'INCOME') {
        previous.totalIncome += tx.totalPrice;
      }
    }

    // Account cashflow math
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

  const budgetVsActual = categories.map((cat) => {
    const actual = currCatMap.get(cat.id) || 0;
    const prevActual = prevCatMap.get(cat.id) || 0;
    const variance = cat.budgetAllocation - actual;
    const utilizationPct =
      cat.budgetAllocation > 0 ? Number(((actual / cat.budgetAllocation) * 100).toFixed(1)) : 0;
    return {
      id: cat.id as string | null,
      name: cat.name,
      budgetAllocation: cat.budgetAllocation,
      actual,
      prevActual,
      variance,
      utilizationPct,
      momPct: pctChange(actual, prevActual),
    };
  });

  const uncatActual = currCatMap.get('__UNCATEGORIZED__') || 0;
  const uncatPrev = prevCatMap.get('__UNCATEGORIZED__') || 0;
  if (uncatActual > 0 || uncatPrev > 0) {
    budgetVsActual.push({
      id: null,
      name: 'Belum dikategorikan',
      budgetAllocation: 0,
      actual: uncatActual,
      prevActual: uncatPrev,
      variance: -uncatActual,
      utilizationPct: 0,
      momPct: pctChange(uncatActual, uncatPrev),
    });
  }

  const accountCashflow = accounts.map((acc) => {
    const s = accStats.get(acc.id)!;
    const closingBalance = s.openingBalance + s.inflow + s.transferIn - s.outflow - s.transferOut;
    return {
      id: acc.id,
      name: acc.name,
      accountType: acc.accountType,
      accountNumber: acc.accountNumber,
      openingBalance: s.openingBalance,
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
      totalPrice: tx.totalPrice,
      dataStatus: tx.dataStatus,
    }));

  return c.json({
    success: true,
    period,
    prevPeriod,
    isClosed: !!isClosedRow,
    groupName: group.name,
    budgetLimit: group.budgetLimit,
    generatedAt: new Date().toISOString(),
    current,
    previous,
    delta,
    budgetVsActual,
    accountCashflow,
    monthlyTrend,
    topExpenses,
  });
});
