import { eq, and, inArray } from 'drizzle-orm';
import { db } from '../db/index.js';
import { closedPeriods, financialGroups } from '../db/schema.js';

function getLockScopeGroupIds(groupId: string): string[] {
  const group = db
    .select({ id: financialGroups.id, parentId: financialGroups.parentId })
    .from(financialGroups)
    .where(eq(financialGroups.id, groupId))
    .get();
  if (group?.parentId) {
    return [group.id, group.parentId];
  }
  return [groupId];
}

export function extractPeriod(txDate: string): string {
  return txDate.slice(0, 7);
}

export function isPeriodClosed(groupId: string, txDate: string): boolean {
  const period = extractPeriod(txDate);
  if (!/^\d{4}-\d{2}$/.test(period)) return false;

  const scopeIds = getLockScopeGroupIds(groupId);
  const row = db
    .select({ id: closedPeriods.id })
    .from(closedPeriods)
    .where(and(inArray(closedPeriods.groupId, scopeIds), eq(closedPeriods.period, period)))
    .get();

  return !!row;
}

export function getClosedPeriodsSet(groupId: string): Set<string> {
  const scopeIds = getLockScopeGroupIds(groupId);
  const rows = db
    .select({ period: closedPeriods.period })
    .from(closedPeriods)
    .where(inArray(closedPeriods.groupId, scopeIds))
    .all();

  return new Set(rows.map((r) => r.period));
}
