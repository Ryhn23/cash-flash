import { eq, and } from 'drizzle-orm';
import { db } from '../db/index.js';
import { closedPeriods } from '../db/schema.js';

export function extractPeriod(txDate: string): string {
  return txDate.slice(0, 7);
}

export function isPeriodClosed(groupId: string, txDate: string): boolean {
  const period = extractPeriod(txDate);
  if (!/^\d{4}-\d{2}$/.test(period)) return false;

  const row = db
    .select({ id: closedPeriods.id })
    .from(closedPeriods)
    .where(and(eq(closedPeriods.groupId, groupId), eq(closedPeriods.period, period)))
    .get();

  return !!row;
}

export function getClosedPeriodsSet(groupId: string): Set<string> {
  const rows = db
    .select({ period: closedPeriods.period })
    .from(closedPeriods)
    .where(eq(closedPeriods.groupId, groupId))
    .all();

  return new Set(rows.map((r) => r.period));
}
