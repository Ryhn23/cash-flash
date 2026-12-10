import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { eq, and, desc, like } from 'drizzle-orm';
import { v4 as uuidv4 } from 'uuid';
import { db } from '../db/index.js';
import { closedPeriods, transactions, users } from '../db/schema.js';
import { stripHtml } from '../utils/security.js';
import { authMiddleware } from '../middleware/auth.js';
import { csrfProtection } from '../middleware/csrf.js';
import { requireGroupAccess } from '../middleware/rbac.js';
import { recordAuditLog } from '../services/audit.js';
import type { AppEnv } from '../types/env.js';

export const periodsRouter = new Hono<AppEnv>();

periodsRouter.use('*', authMiddleware, csrfProtection);

const PERIOD_REGEX = /^\d{4}-\d{2}$/;

// GET /api/groups/:groupId/periods
periodsRouter.get('/:groupId/periods', requireGroupAccess('VIEWER'), async (c) => {
  const groupId = c.req.param('groupId');

  const closedRows = db
    .select({
      id: closedPeriods.id,
      groupId: closedPeriods.groupId,
      period: closedPeriods.period,
      closedBy: closedPeriods.closedBy,
      closedByName: users.name,
      closedAt: closedPeriods.closedAt,
      note: closedPeriods.note,
    })
    .from(closedPeriods)
    .innerJoin(users, eq(closedPeriods.closedBy, users.id))
    .where(eq(closedPeriods.groupId, groupId))
    .orderBy(desc(closedPeriods.period))
    .all();

  const closedMap = new Map(closedRows.map((r) => [r.period, r]));

  const txRows = db
    .select({
      txDate: transactions.txDate,
      type: transactions.type,
      totalPrice: transactions.totalPrice,
      approvalStatus: transactions.approvalStatus,
    })
    .from(transactions)
    .where(eq(transactions.groupId, groupId))
    .all();

  const periodAgg = new Map<
    string,
    { txCount: number; pendingCount: number; totalExpense: number; totalIncome: number }
  >();

  for (const tx of txRows) {
    const p = tx.txDate.slice(0, 7);
    if (!PERIOD_REGEX.test(p)) continue;
    if (!periodAgg.has(p)) {
      periodAgg.set(p, { txCount: 0, pendingCount: 0, totalExpense: 0, totalIncome: 0 });
    }
    const agg = periodAgg.get(p)!;
    agg.txCount += 1;
    if (tx.approvalStatus === 'PENDING') agg.pendingCount += 1;
    if (tx.approvalStatus !== 'REJECTED') {
      if (tx.type === 'EXPENSE') agg.totalExpense += tx.totalPrice;
      else if (tx.type === 'INCOME') agg.totalIncome += tx.totalPrice;
    }
  }

  for (const r of closedRows) {
    if (!periodAgg.has(r.period)) {
      periodAgg.set(r.period, { txCount: 0, pendingCount: 0, totalExpense: 0, totalIncome: 0 });
    }
  }

  const summary = Array.from(periodAgg.entries())
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([period, agg]) => {
      const closed = closedMap.get(period);
      return {
        period,
        txCount: agg.txCount,
        pendingCount: agg.pendingCount,
        totalExpense: agg.totalExpense,
        totalIncome: agg.totalIncome,
        isClosed: !!closed,
        closedAt: closed?.closedAt || null,
        closedByName: closed?.closedByName || null,
        note: closed?.note || null,
      };
    });

  return c.json({
    success: true,
    closedPeriods: closedRows,
    summary,
  });
});

// POST /api/groups/:groupId/periods/close
periodsRouter.post(
  '/:groupId/periods/close',
  requireGroupAccess('GROUP_MANAGER'),
  zValidator(
    'json',
    z.object({
      period: z.string().regex(PERIOD_REGEX, 'Format periode harus YYYY-MM'),
      note: z
        .string()
        .trim()
        .max(300)
        .transform((v) => (v ? stripHtml(v) : ''))
        .optional(),
    })
  ),
  async (c) => {
    const actor = c.get('user');
    const groupId = c.req.param('groupId');
    const { period, note } = c.req.valid('json');

    const existing = db
      .select({ id: closedPeriods.id })
      .from(closedPeriods)
      .where(and(eq(closedPeriods.groupId, groupId), eq(closedPeriods.period, period)))
      .get();

    if (existing) {
      return c.json({ success: false, error: `Periode ${period} sudah ditutup buku` }, 400);
    }

    const pendingTx = db
      .select({ id: transactions.id })
      .from(transactions)
      .where(
        and(
          eq(transactions.groupId, groupId),
          like(transactions.txDate, `${period}-%`),
          eq(transactions.approvalStatus, 'PENDING')
        )
      )
      .get();

    if (pendingTx) {
      return c.json(
        {
          success: false,
          error: `Masih ada transaksi menunggu persetujuan pada periode ${period}. Selesaikan sebelum tutup buku.`,
        },
        400
      );
    }

    const id = uuidv4();
    db.insert(closedPeriods)
      .values({
        id,
        groupId,
        period,
        closedBy: actor.id,
        note: note || null,
      })
      .run();

    recordAuditLog({
      groupId,
      actorId: actor.id,
      action: 'CLOSE_PERIOD',
      entityType: 'PERIOD',
      entityId: period,
      newValues: { period, note: note || null },
    });

    return c.json({ success: true, message: `Periode ${period} berhasil ditutup buku` });
  }
);

// DELETE /api/groups/:groupId/periods/:period
periodsRouter.delete(
  '/:groupId/periods/:period',
  requireGroupAccess('GROUP_MANAGER'),
  async (c) => {
    const actor = c.get('user');
    const groupId = c.req.param('groupId');
    const period = c.req.param('period');

    if (!PERIOD_REGEX.test(period)) {
      return c.json({ success: false, error: 'Format periode harus YYYY-MM' }, 400);
    }

    const existing = db
      .select()
      .from(closedPeriods)
      .where(and(eq(closedPeriods.groupId, groupId), eq(closedPeriods.period, period)))
      .get();

    if (!existing) {
      return c.json({ success: false, error: `Periode ${period} tidak dalam status tutup buku` }, 404);
    }

    db.delete(closedPeriods)
      .where(and(eq(closedPeriods.groupId, groupId), eq(closedPeriods.period, period)))
      .run();

    recordAuditLog({
      groupId,
      actorId: actor.id,
      action: 'REOPEN_PERIOD',
      entityType: 'PERIOD',
      entityId: period,
      oldValues: { period, note: existing.note },
    });

    return c.json({ success: true, message: `Periode ${period} berhasil dibuka kembali` });
  }
);
