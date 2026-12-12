import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { eq, and, ne, sql, inArray } from 'drizzle-orm';
import { v4 as uuidv4 } from 'uuid';
import { db } from '../db/index.js';
import { fundingSources, transactions, type FinancialGroup } from '../db/schema.js';
import { getChildSubGroupIds, getTreasuryGroupId, isSubGroup } from '../services/hierarchy.js';
import { stripHtml } from '../utils/security.js';
import { zodErrorHook } from '../utils/validation.js';
import { authMiddleware } from '../middleware/auth.js';
import { csrfProtection } from '../middleware/csrf.js';
import { requireGroupAccess } from '../middleware/rbac.js';
import { recordAuditLog } from '../services/audit.js';
import type { AppEnv } from '../types/env.js';

export const fundingSourcesRouter = new Hono<AppEnv>();

fundingSourcesRouter.use('*', authMiddleware, csrfProtection);

const createFundingSourceSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Nama sumber dana wajib diisi')
    .max(100, 'Nama sumber dana maksimal 100 karakter')
    .transform(stripHtml),
  sourceType: z.enum(['DONOR', 'FOUNDATION', 'GRANT', 'INTERNAL', 'OTHER']).default('DONOR'),
  description: z
    .string()
    .trim()
    .max(300, 'Keterangan sumber dana maksimal 300 karakter')
    .transform((v) => (v ? stripHtml(v) : null))
    .nullable()
    .optional(),
});

const updateFundingSourceSchema = createFundingSourceSchema.partial();

// GET /api/groups/:groupId/funding-sources - List funding sources with flow totals
fundingSourcesRouter.get('/:groupId/funding-sources', requireGroupAccess('VIEWER'), async (c) => {
  const groupId = c.req.param('groupId');
  const group = c.get('group') as FinancialGroup;
  const treasuryGroupId = getTreasuryGroupId(group);
  const sub = isSubGroup(group);

  const rows = db
    .select()
    .from(fundingSources)
    .where(eq(fundingSources.groupId, treasuryGroupId))
    .all();

  const scopeGroupIds =
    group.groupType === 'MAIN' ? [groupId, ...getChildSubGroupIds(groupId)] : [groupId];

  const aggRows = db
    .select({
      fundingSourceId: transactions.fundingSourceId,
      incomeTotal: sql<number>`COALESCE(SUM(CASE WHEN ${transactions.type} = 'INCOME' THEN ${transactions.totalPrice} ELSE 0 END), 0)`,
      expenseTotal: sql<number>`COALESCE(SUM(CASE WHEN ${transactions.type} = 'EXPENSE' THEN ${transactions.totalPrice} ELSE 0 END), 0)`,
      txCount: sql<number>`COUNT(*)`,
    })
    .from(transactions)
    .where(
      and(
        inArray(transactions.groupId, scopeGroupIds),
        ne(transactions.approvalStatus, 'REJECTED'),
        ne(transactions.type, 'TRANSFER'),
        ...(sub ? [eq(transactions.type, 'EXPENSE')] : [])
      )
    )
    .groupBy(transactions.fundingSourceId)
    .all();

  const aggMap = new Map<string, { incomeTotal: number; expenseTotal: number; txCount: number }>();
  for (const r of aggRows) {
    if (r.fundingSourceId) {
      aggMap.set(r.fundingSourceId, {
        incomeTotal: sub ? 0 : Number(r.incomeTotal || 0),
        expenseTotal: Number(r.expenseTotal || 0),
        txCount: Number(r.txCount || 0),
      });
    }
  }

  const sources = rows.map((s) => {
    const agg = aggMap.get(s.id) || { incomeTotal: 0, expenseTotal: 0, txCount: 0 };
    return {
      ...s,
      incomeTotal: agg.incomeTotal,
      expenseTotal: agg.expenseTotal,
      netFlow: agg.incomeTotal - agg.expenseTotal,
      txCount: agg.txCount,
    };
  });

  return c.json({ success: true, fundingSources: sources });
});

// POST /api/groups/:groupId/funding-sources - Create funding source (GROUP_MANAGER)
fundingSourcesRouter.post(
  '/:groupId/funding-sources',
  requireGroupAccess('GROUP_MANAGER'),
  zValidator('json', createFundingSourceSchema, zodErrorHook),
  async (c) => {
    const actor = c.get('user');
    const groupId = c.req.param('groupId');
    const group = c.get('group') as FinancialGroup;
    if (isSubGroup(group)) {
      return c.json({ success: false, error: 'Sumber dana dikelola terpusat di Grup Utama' }, 400);
    }
    const { name, sourceType, description } = c.req.valid('json');

    const existing = db
      .select({ id: fundingSources.id })
      .from(fundingSources)
      .where(and(eq(fundingSources.groupId, groupId), eq(fundingSources.name, name)))
      .get();

    if (existing) {
      return c.json({ success: false, error: 'Sumber dana dengan nama ini sudah ada di grup' }, 400);
    }

    const id = uuidv4();
    db.insert(fundingSources)
      .values({
        id,
        groupId,
        name,
        sourceType,
        description: description ?? null,
      })
      .run();

    recordAuditLog({
      groupId,
      actorId: actor.id,
      action: 'CREATE_FUNDING_SOURCE',
      entityType: 'FUNDING_SOURCE',
      entityId: id,
      newValues: { name, sourceType },
    });

    const created = db.select().from(fundingSources).where(eq(fundingSources.id, id)).get();
    return c.json({
      success: true,
      fundingSourceId: id,
      fundingSource: {
        ...created,
        incomeTotal: 0,
        expenseTotal: 0,
        netFlow: 0,
        txCount: 0,
      },
    });
  }
);

// PATCH /api/groups/:groupId/funding-sources/:sourceId - Update funding source (GROUP_MANAGER)
fundingSourcesRouter.patch(
  '/:groupId/funding-sources/:sourceId',
  requireGroupAccess('GROUP_MANAGER'),
  zValidator('json', updateFundingSourceSchema, zodErrorHook),
  async (c) => {
    const actor = c.get('user');
    const groupId = c.req.param('groupId');
    const sourceId = c.req.param('sourceId');
    const group = c.get('group') as FinancialGroup;
    if (isSubGroup(group)) {
      return c.json({ success: false, error: 'Sumber dana dikelola terpusat di Grup Utama' }, 400);
    }
    const updates = c.req.valid('json');

    const current = db
      .select()
      .from(fundingSources)
      .where(and(eq(fundingSources.id, sourceId), eq(fundingSources.groupId, groupId)))
      .get();

    if (!current) {
      return c.json({ success: false, error: 'Sumber dana tidak ditemukan pada grup ini' }, 404);
    }

    if (updates.name && updates.name !== current.name) {
      const dup = db
        .select({ id: fundingSources.id })
        .from(fundingSources)
        .where(and(eq(fundingSources.groupId, groupId), eq(fundingSources.name, updates.name)))
        .get();
      if (dup) {
        return c.json({ success: false, error: 'Sumber dana dengan nama ini sudah ada di grup' }, 400);
      }
    }

    const setValues: Record<string, unknown> = {};
    if (updates.name !== undefined) setValues.name = updates.name;
    if (updates.sourceType !== undefined) setValues.sourceType = updates.sourceType;
    if (updates.description !== undefined) setValues.description = updates.description;

    if (Object.keys(setValues).length > 0) {
      db.update(fundingSources)
        .set(setValues)
        .where(and(eq(fundingSources.id, sourceId), eq(fundingSources.groupId, groupId)))
        .run();
    }

    const updated = db
      .select()
      .from(fundingSources)
      .where(and(eq(fundingSources.id, sourceId), eq(fundingSources.groupId, groupId)))
      .get();

    recordAuditLog({
      groupId,
      actorId: actor.id,
      action: 'UPDATE_FUNDING_SOURCE',
      entityType: 'FUNDING_SOURCE',
      entityId: sourceId,
      oldValues: {
        name: current.name,
        sourceType: current.sourceType,
        description: current.description,
      },
      newValues: setValues,
    });

    return c.json({ success: true, fundingSource: updated });
  }
);

// DELETE /api/groups/:groupId/funding-sources/:sourceId - Delete funding source (GROUP_MANAGER)
fundingSourcesRouter.delete(
  '/:groupId/funding-sources/:sourceId',
  requireGroupAccess('GROUP_MANAGER'),
  async (c) => {
    const actor = c.get('user');
    const groupId = c.req.param('groupId');
    const sourceId = c.req.param('sourceId');
    const group = c.get('group') as FinancialGroup;
    if (isSubGroup(group)) {
      return c.json({ success: false, error: 'Sumber dana dikelola terpusat di Grup Utama' }, 400);
    }

    const current = db
      .select()
      .from(fundingSources)
      .where(and(eq(fundingSources.id, sourceId), eq(fundingSources.groupId, groupId)))
      .get();

    if (!current) {
      return c.json({ success: false, error: 'Sumber dana tidak ditemukan pada grup ini' }, 404);
    }

    db.delete(fundingSources)
      .where(and(eq(fundingSources.id, sourceId), eq(fundingSources.groupId, groupId)))
      .run();

    recordAuditLog({
      groupId,
      actorId: actor.id,
      action: 'DELETE_FUNDING_SOURCE',
      entityType: 'FUNDING_SOURCE',
      entityId: sourceId,
      oldValues: { name: current.name, sourceType: current.sourceType },
    });

    return c.json({ success: true, message: 'Sumber dana berhasil dihapus' });
  }
);
