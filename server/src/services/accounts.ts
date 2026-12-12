import { eq, and, lte, ne, asc, inArray } from 'drizzle-orm';
import { db } from '../db/index.js';
import { cashAccounts, financialGroups, transactions } from '../db/schema.js';
import { getChildSubGroupIds, getTreasuryGroupId, isSubGroup } from './hierarchy.js';

export interface AccountBalanceSummary {
  id: string;
  groupId: string;
  name: string;
  accountType: 'CASH' | 'BANK' | 'EWALLET' | 'PETTY_CASH';
  bankName: string | null;
  accountNumber: string | null;
  currency: string | null;
  initialBalance: number;
  openingOriginalAmount: number | null;
  openingExchangeRate: number | null;
  openingDate: string | null;
  openingConversionNote: string | null;
  isDefault: number;
  createdAt: string;
  totalIn: number;
  totalOut: number;
  currentBalance: number;
  txCount: number;
  balanceHidden?: boolean;
}

export function getDefaultAccountId(groupId: string): string | null {
  const group = db
    .select({ id: financialGroups.id, parentId: financialGroups.parentId })
    .from(financialGroups)
    .where(eq(financialGroups.id, groupId))
    .get();
  const treasuryGroupId = group ? getTreasuryGroupId(group) : groupId;

  const defaultAcc = db
    .select({ id: cashAccounts.id })
    .from(cashAccounts)
    .where(and(eq(cashAccounts.groupId, treasuryGroupId), eq(cashAccounts.isDefault, 1)))
    .get();
  if (defaultAcc) return defaultAcc.id;

  const firstAcc = db
    .select({ id: cashAccounts.id })
    .from(cashAccounts)
    .where(eq(cashAccounts.groupId, treasuryGroupId))
    .orderBy(asc(cashAccounts.createdAt))
    .get();
  return firstAcc ? firstAcc.id : null;
}

export function getGroupAccountBalances(groupId: string, upToDate?: string): AccountBalanceSummary[] {
  const group = db
    .select()
    .from(financialGroups)
    .where(eq(financialGroups.id, groupId))
    .get();

  const isSub = group ? isSubGroup(group) : false;
  const treasuryGroupId = group ? getTreasuryGroupId(group) : groupId;

  const accounts = db
    .select()
    .from(cashAccounts)
    .where(eq(cashAccounts.groupId, treasuryGroupId))
    .orderBy(asc(cashAccounts.createdAt))
    .all();

  if (isSub) {
    // Sub-group privacy: only expose account names/metadata and this sub-group's own outflows,
    // never Main Group's initialBalance, inflows, or remaining cash balance.
    const filters = [
      eq(transactions.groupId, groupId),
      eq(transactions.type, 'EXPENSE'),
      ne(transactions.approvalStatus, 'REJECTED'),
    ];
    if (upToDate) {
      filters.push(lte(transactions.txDate, upToDate));
    }

    const txs = db
      .select({
        accountId: transactions.accountId,
        totalPrice: transactions.totalPrice,
      })
      .from(transactions)
      .where(and(...filters))
      .all();

    const outMap = new Map<string, { totalOut: number; txCount: number }>();
    for (const acc of accounts) {
      outMap.set(acc.id, { totalOut: 0, txCount: 0 });
    }
    for (const tx of txs) {
      if (tx.accountId && outMap.has(tx.accountId)) {
        const s = outMap.get(tx.accountId)!;
        s.totalOut += tx.totalPrice;
        s.txCount += 1;
      }
    }

    return accounts.map((acc) => {
      const s = outMap.get(acc.id) || { totalOut: 0, txCount: 0 };
      return {
        ...acc,
        initialBalance: 0,
        openingOriginalAmount: null,
        openingExchangeRate: null,
        openingDate: null,
        openingConversionNote: null,
        totalIn: 0,
        totalOut: s.totalOut,
        currentBalance: 0,
        txCount: s.txCount,
        balanceHidden: true,
      };
    });
  }

  const scopeGroupIds =
    group?.groupType === 'MAIN' ? [group.id, ...getChildSubGroupIds(group.id)] : [groupId];

  const filters = [
    inArray(transactions.groupId, scopeGroupIds),
    ne(transactions.approvalStatus, 'REJECTED'),
  ];
  if (upToDate) {
    filters.push(lte(transactions.txDate, upToDate));
  }

  const txs = db
    .select({
      type: transactions.type,
      accountId: transactions.accountId,
      transferAccountId: transactions.transferAccountId,
      totalPrice: transactions.totalPrice,
    })
    .from(transactions)
    .where(and(...filters))
    .all();

  const statsMap = new Map<string, { totalIn: number; totalOut: number; txCount: number }>();
  for (const acc of accounts) {
    statsMap.set(acc.id, { totalIn: 0, totalOut: 0, txCount: 0 });
  }

  for (const tx of txs) {
    if (tx.type === 'INCOME' && tx.accountId && statsMap.has(tx.accountId)) {
      const s = statsMap.get(tx.accountId)!;
      s.totalIn += tx.totalPrice;
      s.txCount += 1;
    } else if (tx.type === 'EXPENSE' && tx.accountId && statsMap.has(tx.accountId)) {
      const s = statsMap.get(tx.accountId)!;
      s.totalOut += tx.totalPrice;
      s.txCount += 1;
    } else if (tx.type === 'TRANSFER') {
      if (tx.accountId && statsMap.has(tx.accountId)) {
        const src = statsMap.get(tx.accountId)!;
        src.totalOut += tx.totalPrice;
        src.txCount += 1;
      }
      if (tx.transferAccountId && statsMap.has(tx.transferAccountId)) {
        const dst = statsMap.get(tx.transferAccountId)!;
        dst.totalIn += tx.totalPrice;
        dst.txCount += 1;
      }
    }
  }

  return accounts.map((acc) => {
    const s = statsMap.get(acc.id) || { totalIn: 0, totalOut: 0, txCount: 0 };
    return {
      ...acc,
      totalIn: s.totalIn,
      totalOut: s.totalOut,
      currentBalance: acc.initialBalance + s.totalIn - s.totalOut,
      txCount: s.txCount,
    };
  });
}
