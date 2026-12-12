import { Hono } from 'hono';
import { eq, and, ne, desc, gte, lte, sql, inArray, type SQL } from 'drizzle-orm';
import { db } from '../db/index.js';
import {
  groupCategories,
  groupPrograms,
  fundingSources,
  transactions,
  type FinancialGroup,
} from '../db/schema.js';
import { authMiddleware } from '../middleware/auth.js';
import { requireGroupAccess } from '../middleware/rbac.js';
import { getGroupAccountBalances } from '../services/accounts.js';
import { getChildSubGroups, getTreasuryGroupId, isMainGroup, isSubGroup } from '../services/hierarchy.js';
import { normalizeCurrency, roundForCurrency } from '../utils/currency.js';
import type { AppEnv } from '../types/env.js';

export const analyticsRouter = new Hono<AppEnv>();

analyticsRouter.use('*', authMiddleware);

const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

// GET /api/groups/:groupId/analytics - Fast SQL-aggregated telemetry
analyticsRouter.get('/:groupId/analytics', requireGroupAccess('VIEWER'), async (c) => {
  const groupId = c.req.param('groupId');
  const group = c.get('group') as FinancialGroup;

  const rawStart = c.req.query('startDate');
  const rawEnd = c.req.query('endDate');
  const startDate = rawStart && DATE_REGEX.test(rawStart) ? rawStart : undefined;
  const endDate = rawEnd && DATE_REGEX.test(rawEnd) ? rawEnd : undefined;

  const main = isMainGroup(group);
  const sub = isSubGroup(group);
  const childSubs = main ? getChildSubGroups(groupId) : [];
  const childSubIds = childSubs.map((s) => s.id);
  const scopeGroupIds = main ? [groupId, ...childSubIds] : [groupId];
  const treasuryGroupId = getTreasuryGroupId(group);

  const dateFilters: SQL[] = [inArray(transactions.groupId, scopeGroupIds)];
  if (startDate) dateFilters.push(gte(transactions.txDate, startDate));
  if (endDate) dateFilters.push(lte(transactions.txDate, endDate));

  const baseFilters: SQL[] = [...dateFilters, ne(transactions.approvalStatus, 'REJECTED')];
  const whereClause = and(...baseFilters);

  // 1. Compute KPI & statistical metrics using native SQLite aggregations
  const [kpiRow] = db
    .select({
      totalExpense: sql<number>`COALESCE(SUM(CASE WHEN ${transactions.type} = 'EXPENSE' THEN ${transactions.totalPrice} ELSE 0 END), 0)`,
      totalIncome: sql<number>`COALESCE(SUM(CASE WHEN ${transactions.type} = 'INCOME' THEN ${transactions.totalPrice} ELSE 0 END), 0)`,
      totalTransfer: sql<number>`COALESCE(SUM(CASE WHEN ${transactions.type} = 'TRANSFER' THEN ${transactions.totalPrice} ELSE 0 END), 0)`,
      totalTransactions: sql<number>`COUNT(*)`,
      expenseCount: sql<number>`COALESCE(SUM(CASE WHEN ${transactions.type} = 'EXPENSE' THEN 1 ELSE 0 END), 0)`,
      incomeCount: sql<number>`COALESCE(SUM(CASE WHEN ${transactions.type} = 'INCOME' THEN 1 ELSE 0 END), 0)`,
      maxExpense: sql<number>`COALESCE(MAX(CASE WHEN ${transactions.type} = 'EXPENSE' THEN ${transactions.totalPrice} ELSE NULL END), 0)`,
      avgExpense: sql<number>`COALESCE(AVG(CASE WHEN ${transactions.type} = 'EXPENSE' THEN ${transactions.totalPrice} ELSE NULL END), 0)`,
      minExpense: sql<number>`COALESCE(MIN(CASE WHEN ${transactions.type} = 'EXPENSE' THEN ${transactions.totalPrice} ELSE NULL END), 0)`,
      receiptCount: sql<number>`COALESCE(SUM(CASE WHEN ${transactions.receiptPath} IS NOT NULL AND ${transactions.receiptPath} != '' THEN 1 ELSE 0 END), 0)`,
      needsReviewCount: sql<number>`COALESCE(SUM(CASE WHEN ${transactions.dataStatus} IN ('POTENTIAL_DUPLICATE', 'INCOMPLETE') THEN 1 ELSE 0 END), 0)`,
      pendingApprovalCount: sql<number>`COALESCE(SUM(CASE WHEN ${transactions.approvalStatus} = 'PENDING' THEN 1 ELSE 0 END), 0)`,
      pendingApprovalAmount: sql<number>`COALESCE(SUM(CASE WHEN ${transactions.approvalStatus} = 'PENDING' AND ${transactions.type} = 'EXPENSE' THEN ${transactions.totalPrice} ELSE 0 END), 0)`,
    })
    .from(transactions)
    .where(whereClause)
    .all();

  const groupCurrency = normalizeCurrency(group.currency);
  const totalExpense = Number(kpiRow?.totalExpense || 0);
  const totalIncome = sub ? 0 : Number(kpiRow?.totalIncome || 0);
  const totalTransfer = sub ? 0 : Number(kpiRow?.totalTransfer || 0);
  const totalTransactions = Number(kpiRow?.totalTransactions || 0);
  const expenseCount = Number(kpiRow?.expenseCount || 0);
  const incomeCount = sub ? 0 : Number(kpiRow?.incomeCount || 0);
  const maxExpense = Number(kpiRow?.maxExpense || 0);
  const avgExpense = roundForCurrency(Number(kpiRow?.avgExpense || 0), groupCurrency);
  const minExpense = Number(kpiRow?.minExpense || 0);
  const receiptCount = Number(kpiRow?.receiptCount || 0);
  const receiptCoveragePct =
    totalTransactions > 0 ? Math.round((receiptCount / totalTransactions) * 100) : 0;
  const needsReviewCount = Number(kpiRow?.needsReviewCount || 0);
  const pendingApprovalCount = Number(kpiRow?.pendingApprovalCount || 0);
  const pendingApprovalAmount = Number(kpiRow?.pendingApprovalAmount || 0);

  const accountBalances = sub ? [] : getGroupAccountBalances(groupId, endDate);
  const totalCashBalance = sub ? 0 : accountBalances.reduce((sum, a) => sum + a.currentBalance, 0);

  // 2. Fetch group categories
  const categories = db
    .select({
      id: groupCategories.id,
      name: groupCategories.name,
      type: groupCategories.type,
      budgetAllocation: groupCategories.budgetAllocation,
    })
    .from(groupCategories)
    .where(inArray(groupCategories.groupId, scopeGroupIds))
    .all();

  const categoryMap = new Map(categories.map((c) => [c.id, c.name]));

  // 2b. Fetch group programs & funding sources
  const programs = db
    .select({
      id: groupPrograms.id,
      groupId: groupPrograms.groupId,
      name: groupPrograms.name,
      description: groupPrograms.description,
      budgetAllocation: groupPrograms.budgetAllocation,
      isActive: groupPrograms.isActive,
    })
    .from(groupPrograms)
    .where(inArray(groupPrograms.groupId, scopeGroupIds))
    .all();
  const programMap = new Map(programs.map((p) => [p.id, p.name]));

  const sources = db
    .select({
      id: fundingSources.id,
      name: fundingSources.name,
      sourceType: fundingSources.sourceType,
    })
    .from(fundingSources)
    .where(eq(fundingSources.groupId, treasuryGroupId))
    .all();
  const sourceMap = new Map(sources.map((s) => [s.id, s.name]));

  // Budget & Cash Position calculation
  const totalProgramAllocations = programs.reduce((s, p) => s + (p.budgetAllocation || 0), 0);
  const budgetEffective = main
    ? (totalIncome > 0 ? totalIncome : group.budgetLimit)
    : (group.budgetLimit > 0 ? group.budgetLimit : totalProgramAllocations);
  const remainingBalance = main ? totalCashBalance : budgetEffective - totalExpense;
  const remainingPercentage =
    budgetEffective > 0 ? Math.max(0, Math.round((remainingBalance / budgetEffective) * 100)) : 0;
  const budgetUtilizationPct =
    budgetEffective > 0 ? Number(((totalExpense / budgetEffective) * 100).toFixed(1)) : 0;

  // 3. Category Breakdown aggregated directly via SQL GROUP BY
  const catAggRows = db
    .select({
      categoryId: transactions.categoryId,
      count: sql<number>`COUNT(*)`,
      total: sql<number>`COALESCE(SUM(${transactions.totalPrice}), 0)`,
    })
    .from(transactions)
    .where(and(...baseFilters, eq(transactions.type, 'EXPENSE')))
    .groupBy(transactions.categoryId)
    .all();

  const catAggMap = new Map<string | null, { count: number; total: number }>();
  for (const row of catAggRows) {
    catAggMap.set(row.categoryId, {
      count: Number(row.count),
      total: Number(row.total),
    });
  }

  let categoryBreakdown: Array<{
    id: string | null;
    name: string;
    count: number;
    total: number;
    allocation: number;
    percentage: number;
  }> = [];

  if (main) {
    // Consolidate categories with identical names across child Sub-Groups
    const byName = new Map<string, { id: string | null; name: string; count: number; total: number; allocation: number }>();
    for (const cat of categories) {
      const agg = catAggMap.get(cat.id) || { count: 0, total: 0 };
      const key = cat.name.trim().toLowerCase();
      const prev = byName.get(key);
      if (prev) {
        prev.count += agg.count;
        prev.total += agg.total;
        prev.allocation += cat.budgetAllocation;
      } else {
        byName.set(key, {
          id: cat.id,
          name: cat.name,
          count: agg.count,
          total: agg.total,
          allocation: cat.budgetAllocation,
        });
      }
    }
    categoryBreakdown = Array.from(byName.values()).map((c) => ({
      ...c,
      percentage: totalExpense > 0 ? Number(((c.total / totalExpense) * 100).toFixed(1)) : 0,
    }));
  } else {
    categoryBreakdown = categories.map((cat) => {
      const agg = catAggMap.get(cat.id) || { count: 0, total: 0 };
      return {
        id: cat.id,
        name: cat.name,
        count: agg.count,
        total: agg.total,
        allocation: cat.budgetAllocation,
        percentage: totalExpense > 0 ? Number(((agg.total / totalExpense) * 100).toFixed(1)) : 0,
      };
    });
  }

  // Check for uncategorized expenses
  const uncategorizedAgg = catAggMap.get(null);
  if (uncategorizedAgg && uncategorizedAgg.count > 0) {
    categoryBreakdown.push({
      id: null,
      name: 'Belum dikategorikan',
      count: uncategorizedAgg.count,
      total: uncategorizedAgg.total,
      allocation: 0,
      percentage: totalExpense > 0 ? Number(((uncategorizedAgg.total / totalExpense) * 100).toFixed(1)) : 0,
    });
  } else {
    categoryBreakdown.push({
      id: null,
      name: 'Belum dikategorikan',
      count: 0,
      total: 0,
      allocation: 0,
      percentage: 0,
    });
  }

  // 4. Reconciliation Check
  const sumFromLedger = totalExpense;
  const sumFromCategoryBreakdown = categoryBreakdown.reduce((sum, c) => sum + c.total, 0);
  const reconciliationStatus =
    Math.abs(sumFromLedger - sumFromCategoryBreakdown) < 0.005
      ? 'OK - Sama'
      : 'Selisih';

  // 4b. Program Breakdown aggregated directly via SQL GROUP BY (EXPENSE only)
  const progAggRows = db
    .select({
      programId: transactions.programId,
      count: sql<number>`COUNT(*)`,
      expenseTotal: sql<number>`COALESCE(SUM(CASE WHEN ${transactions.expenseKind} != 'DEBT_SETTLEMENT' THEN ${transactions.totalPrice} ELSE 0 END), 0)`,
      settlementTotal: sql<number>`COALESCE(SUM(CASE WHEN ${transactions.expenseKind} = 'DEBT_SETTLEMENT' THEN ${transactions.totalPrice} ELSE 0 END), 0)`,
    })
    .from(transactions)
    .where(and(...baseFilters, eq(transactions.type, 'EXPENSE')))
    .groupBy(transactions.programId)
    .all();

  const progAggMap = new Map<string | null, { count: number; expenseTotal: number; settlementTotal: number }>();
  for (const row of progAggRows) {
    progAggMap.set(row.programId, {
      count: Number(row.count),
      expenseTotal: Number(row.expenseTotal),
      settlementTotal: Number(row.settlementTotal),
    });
  }

  const programBreakdown: Array<{
    id: string | null;
    name: string;
    description: string | null;
    budgetAllocation: number;
    isActive: number;
    count: number;
    expenseTotal: number;
    settlementTotal: number;
    netSpent: number;
    remainingBudget: number;
    utilizationPct: number;
    percentage: number;
  }> = programs.map((p) => {
    const agg = progAggMap.get(p.id) || { count: 0, expenseTotal: 0, settlementTotal: 0 };
    const netSpent = Math.max(0, agg.expenseTotal - agg.settlementTotal);
    const remainingBudget = p.budgetAllocation - agg.expenseTotal + agg.settlementTotal;
    return {
      id: p.id,
      name: p.name,
      description: p.description,
      budgetAllocation: p.budgetAllocation,
      isActive: p.isActive,
      count: agg.count,
      expenseTotal: agg.expenseTotal,
      settlementTotal: agg.settlementTotal,
      netSpent,
      remainingBudget,
      utilizationPct:
        p.budgetAllocation > 0
          ? Number(((netSpent / p.budgetAllocation) * 100).toFixed(1))
          : 0,
      percentage: totalExpense > 0 ? Number(((agg.expenseTotal / totalExpense) * 100).toFixed(1)) : 0,
    };
  });

  const unassignedProg = progAggMap.get(null);
  if (unassignedProg && unassignedProg.expenseTotal > 0) {
    programBreakdown.push({
      id: null,
      name: 'Tanpa Program',
      description: null,
      budgetAllocation: 0,
      isActive: 1,
      count: unassignedProg.count,
      expenseTotal: unassignedProg.expenseTotal,
      settlementTotal: unassignedProg.settlementTotal,
      netSpent: unassignedProg.expenseTotal,
      remainingBudget: -unassignedProg.expenseTotal,
      utilizationPct: 0,
      percentage: totalExpense > 0 ? Number(((unassignedProg.expenseTotal / totalExpense) * 100).toFixed(1)) : 0,
    });
  }

  // 4c. Funding Source Breakdown
  const fundAggRows = db
    .select({
      fundingSourceId: transactions.fundingSourceId,
      count: sql<number>`COUNT(*)`,
      incomeTotal: sql<number>`COALESCE(SUM(CASE WHEN ${transactions.type} = 'INCOME' THEN ${transactions.totalPrice} ELSE 0 END), 0)`,
      expenseTotal: sql<number>`COALESCE(SUM(CASE WHEN ${transactions.type} = 'EXPENSE' THEN ${transactions.totalPrice} ELSE 0 END), 0)`,
    })
    .from(transactions)
    .where(and(...baseFilters, ne(transactions.type, 'TRANSFER'), ...(sub ? [eq(transactions.type, 'EXPENSE')] : [])))
    .groupBy(transactions.fundingSourceId)
    .all();

  const fundAggMap = new Map<string | null, { count: number; incomeTotal: number; expenseTotal: number }>();
  for (const row of fundAggRows) {
    fundAggMap.set(row.fundingSourceId, {
      count: Number(row.count),
      incomeTotal: sub ? 0 : Number(row.incomeTotal),
      expenseTotal: Number(row.expenseTotal),
    });
  }

  const fundingSourceBreakdown = sources.map((s) => {
    const agg = fundAggMap.get(s.id) || { count: 0, incomeTotal: 0, expenseTotal: 0 };
    return {
      id: s.id as string | null,
      name: s.name,
      sourceType: s.sourceType,
      count: agg.count,
      incomeTotal: agg.incomeTotal,
      expenseTotal: agg.expenseTotal,
      netFlow: agg.incomeTotal - agg.expenseTotal,
    };
  });

  // 4d. Sub-Group Breakdown (for MAIN groups)
  const subNameMap = new Map(childSubs.map((s) => [s.id, s.name]));
  const subGroupBreakdown = main
    ? childSubs.map((sg) => {
        const sgAggRows = db
          .select({
            count: sql<number>`COUNT(*)`,
            totalExpense: sql<number>`COALESCE(SUM(CASE WHEN ${transactions.type} = 'EXPENSE' THEN ${transactions.totalPrice} ELSE 0 END), 0)`,
          })
          .from(transactions)
          .where(and(...baseFilters, eq(transactions.groupId, sg.id), eq(transactions.type, 'EXPENSE')))
          .all();
        const sgCount = Number(sgAggRows[0]?.count || 0);
        const sgExpense = Number(sgAggRows[0]?.totalExpense || 0);
        const sgPrograms = programs.filter((p) => p.groupId === sg.id);
        const sgProgramBudget = sgPrograms.reduce((s, p) => s + (p.budgetAllocation || 0), 0);
        const effectiveCap = sg.budgetLimit > 0 ? sg.budgetLimit : sgProgramBudget;
        return {
          id: sg.id,
          name: sg.name,
          slug: sg.slug,
          budgetLimit: sg.budgetLimit,
          totalAllocatedProgramBudget: sgProgramBudget,
          totalExpense: sgExpense,
          remainingBudget: effectiveCap - sgExpense,
          txCount: sgCount,
          utilizationPct: effectiveCap > 0 ? Number(((sgExpense / effectiveCap) * 100).toFixed(1)) : 0,
          percentage: totalExpense > 0 ? Number(((sgExpense / totalExpense) * 100).toFixed(1)) : 0,
        };
      })
    : [];

  // 5. Trend Timeline aggregated via SQL GROUP BY tx_date
  const timelineRows = db
    .select({
      date: transactions.txDate,
      expense: sql<number>`COALESCE(SUM(CASE WHEN ${transactions.type} = 'EXPENSE' THEN ${transactions.totalPrice} ELSE 0 END), 0)`,
      income: sql<number>`COALESCE(SUM(CASE WHEN ${transactions.type} = 'INCOME' THEN ${transactions.totalPrice} ELSE 0 END), 0)`,
      count: sql<number>`COUNT(*)`,
    })
    .from(transactions)
    .where(whereClause)
    .groupBy(transactions.txDate)
    .orderBy(transactions.txDate)
    .all();

  let cumulativeExpense = 0;
  const timeline = timelineRows.map((r) => {
    const expense = Number(r.expense);
    const income = Number(r.income);
    cumulativeExpense += expense;
    return {
      date: r.date,
      expense,
      income,
      count: Number(r.count),
      cumulativeExpense,
      runningBalance: budgetEffective - cumulativeExpense,
    };
  });

  // 6. Top 7 Expense Items via SQL ORDER BY total_price DESC LIMIT 7
  const topExpensesRows = db
    .select({
      id: transactions.id,
      groupId: transactions.groupId,
      txDate: transactions.txDate,
      description: transactions.description,
      categoryId: transactions.categoryId,
      programId: transactions.programId,
      fundingSourceId: transactions.fundingSourceId,
      totalPrice: transactions.totalPrice,
      currency: transactions.currency,
      exchangeRate: transactions.exchangeRate,
      originalTotalPrice: transactions.originalTotalPrice,
      conversionNote: transactions.conversionNote,
      dataStatus: transactions.dataStatus,
    })
    .from(transactions)
    .where(and(...baseFilters, eq(transactions.type, 'EXPENSE')))
    .orderBy(desc(transactions.totalPrice))
    .limit(7)
    .all();

  const topExpenses = topExpensesRows.map((t) => ({
    id: t.id,
    txDate: t.txDate,
    description: t.description,
    subGroupName: main ? subNameMap.get(t.groupId) || null : null,
    categoryName: t.categoryId ? categoryMap.get(t.categoryId) || 'Lainnya' : 'Belum dikategorikan',
    programName: t.programId ? programMap.get(t.programId) || null : null,
    fundingSourceName: t.fundingSourceId ? sourceMap.get(t.fundingSourceId) || null : null,
    totalPrice: t.totalPrice,
    currency: t.currency,
    exchangeRate: t.exchangeRate,
    originalTotalPrice: t.originalTotalPrice,
    conversionNote: t.conversionNote,
    dataStatus: t.dataStatus,
  }));

  return c.json({
    success: true,
    groupType: group.groupType,
    parentId: group.parentId,
    currency: groupCurrency,
    kpis: {
      totalExpense,
      totalIncome,
      totalTransfer,
      totalCashBalance,
      hideCashBalance: sub,
      budgetEffective,
      remainingBalance,
      remainingPercentage,
      totalTransactions,
      expenseCount,
      incomeCount,
      maxExpense,
      avgExpense,
      minExpense,
      receiptCount,
      receiptCoveragePct,
      budgetUtilizationPct,
      needsReviewCount,
      pendingApprovalCount,
      pendingApprovalAmount,
      reconciliationStatus,
      sumFromLedger,
      sumFromCategoryBreakdown,
    },
    accountBalances,
    categoryBreakdown,
    programBreakdown,
    fundingSourceBreakdown,
    subGroupBreakdown,
    timeline,
    topExpenses,
  });
});
