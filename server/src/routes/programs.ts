import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { eq, and, ne, sql, inArray } from 'drizzle-orm';
import { v4 as uuidv4 } from 'uuid';
import { db } from '../db/index.js';
import { groupPrograms, transactions, type FinancialGroup } from '../db/schema.js';
import { getChildSubGroups, isMainGroup } from '../services/hierarchy.js';
import { stripHtml } from '../utils/security.js';
import { roundForCurrency } from '../utils/currency.js';
import { zodErrorHook } from '../utils/validation.js';
import { authMiddleware } from '../middleware/auth.js';
import { csrfProtection } from '../middleware/csrf.js';
import { requireGroupAccess } from '../middleware/rbac.js';
import { recordAuditLog } from '../services/audit.js';
import type { AppEnv } from '../types/env.js';

export const programsRouter = new Hono<AppEnv>();

programsRouter.use('*', authMiddleware, csrfProtection);

const createProgramSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Nama program wajib diisi')
    .max(100, 'Nama program maksimal 100 karakter')
    .transform(stripHtml),
  description: z
    .string()
    .trim()
    .max(300, 'Keterangan program maksimal 300 karakter')
    .transform((v) => (v ? stripHtml(v) : null))
    .nullable()
    .optional(),
  budgetAllocation: z.number().finite().min(0, 'Pagu anggaran tidak boleh negatif').default(0),
  isActive: z.number().int().min(0).max(1).default(1),
});

const updateProgramSchema = createProgramSchema.partial();

// GET /api/groups/:groupId/programs - List programs with real-time budget/pagu utilization
programsRouter.get('/:groupId/programs', requireGroupAccess('VIEWER'), async (c) => {
  const groupId = c.req.param('groupId');
  const group = c.get('group') as FinancialGroup;

  if (isMainGroup(group)) {
    const childGroups = getChildSubGroups(groupId);
    const childIds = childGroups.map((g) => g.id);
    if (childIds.length === 0) {
      return c.json({ success: true, programs: [], totalAllocatedBudget: 0 });
    }
    const subNameMap = new Map(childGroups.map((g) => [g.id, g.name]));
    const rows = db.select().from(groupPrograms).where(inArray(groupPrograms.groupId, childIds)).all();
    const aggRows = db
      .select({
        programId: transactions.programId,
        expenseTotal: sql<number>`COALESCE(SUM(CASE WHEN ${transactions.expenseKind} != 'DEBT_SETTLEMENT' THEN ${transactions.totalPrice} ELSE 0 END), 0)`,
        settlementTotal: sql<number>`COALESCE(SUM(CASE WHEN ${transactions.expenseKind} = 'DEBT_SETTLEMENT' THEN ${transactions.totalPrice} ELSE 0 END), 0)`,
        txCount: sql<number>`COUNT(*)`,
      })
      .from(transactions)
      .where(
        and(
          inArray(transactions.groupId, childIds),
          ne(transactions.approvalStatus, 'REJECTED'),
          eq(transactions.type, 'EXPENSE')
        )
      )
      .groupBy(transactions.programId)
      .all();

    const aggMap = new Map<string, { expenseTotal: number; settlementTotal: number; txCount: number }>();
    for (const r of aggRows) {
      if (r.programId) {
        aggMap.set(r.programId, {
          expenseTotal: Number(r.expenseTotal || 0),
          settlementTotal: Number(r.settlementTotal || 0),
          txCount: Number(r.txCount || 0),
        });
      }
    }

    const programs = rows.map((p) => {
      const agg = aggMap.get(p.id) || { expenseTotal: 0, settlementTotal: 0, txCount: 0 };
      const netSpent = Math.max(0, agg.expenseTotal - agg.settlementTotal);
      const remainingBudget = p.budgetAllocation - agg.expenseTotal + agg.settlementTotal;
      const utilizationPct =
        p.budgetAllocation > 0
          ? Number(((netSpent / p.budgetAllocation) * 100).toFixed(1))
          : 0;
      return {
        ...p,
        subGroupName: subNameMap.get(p.groupId) || null,
        expenseTotal: agg.expenseTotal,
        settlementTotal: agg.settlementTotal,
        netSpent,
        remainingBudget,
        utilizationPct,
        txCount: agg.txCount,
      };
    });
    const totalAllocatedBudget = programs.reduce((sum, p) => sum + (p.budgetAllocation || 0), 0);
    return c.json({ success: true, programs, totalAllocatedBudget });
  }

  const rows = db
    .select()
    .from(groupPrograms)
    .where(eq(groupPrograms.groupId, groupId))
    .all();

  const aggRows = db
    .select({
      programId: transactions.programId,
      expenseTotal: sql<number>`COALESCE(SUM(CASE WHEN ${transactions.expenseKind} != 'DEBT_SETTLEMENT' THEN ${transactions.totalPrice} ELSE 0 END), 0)`,
      settlementTotal: sql<number>`COALESCE(SUM(CASE WHEN ${transactions.expenseKind} = 'DEBT_SETTLEMENT' THEN ${transactions.totalPrice} ELSE 0 END), 0)`,
      txCount: sql<number>`COUNT(*)`,
    })
    .from(transactions)
    .where(
      and(
        eq(transactions.groupId, groupId),
        ne(transactions.approvalStatus, 'REJECTED'),
        eq(transactions.type, 'EXPENSE')
      )
    )
    .groupBy(transactions.programId)
    .all();

  const aggMap = new Map<string, { expenseTotal: number; settlementTotal: number; txCount: number }>();
  for (const r of aggRows) {
    if (r.programId) {
      aggMap.set(r.programId, {
        expenseTotal: Number(r.expenseTotal || 0),
        settlementTotal: Number(r.settlementTotal || 0),
        txCount: Number(r.txCount || 0),
      });
    }
  }

  const programs = rows.map((p) => {
    const agg = aggMap.get(p.id) || { expenseTotal: 0, settlementTotal: 0, txCount: 0 };
    const netSpent = Math.max(0, agg.expenseTotal - agg.settlementTotal);
    const remainingBudget = p.budgetAllocation - agg.expenseTotal + agg.settlementTotal;
    const utilizationPct =
      p.budgetAllocation > 0
        ? Number(((netSpent / p.budgetAllocation) * 100).toFixed(1))
        : 0;
    return {
      ...p,
      expenseTotal: agg.expenseTotal,
      settlementTotal: agg.settlementTotal,
      netSpent,
      remainingBudget,
      utilizationPct,
      txCount: agg.txCount,
    };
  });

  const totalAllocatedBudget = programs.reduce((sum, p) => sum + (p.budgetAllocation || 0), 0);

  return c.json({ success: true, programs, totalAllocatedBudget });
});

// POST /api/groups/:groupId/programs - Create program (GROUP_MANAGER)
programsRouter.post(
  '/:groupId/programs',
  requireGroupAccess('GROUP_MANAGER'),
  zValidator('json', createProgramSchema, zodErrorHook),
  async (c) => {
    const actor = c.get('user');
    const groupId = c.req.param('groupId');
    const group = c.get('group') as FinancialGroup;
    if (isMainGroup(group)) {
      return c.json({ success: false, error: 'Program dan pagu anggaran dikelola pada Sub-Grup' }, 400);
    }
    const { name, description, budgetAllocation, isActive } = c.req.valid('json');
    const roundedAllocation = roundForCurrency(budgetAllocation, group.currency);

    const existing = db
      .select({ id: groupPrograms.id })
      .from(groupPrograms)
      .where(and(eq(groupPrograms.groupId, groupId), eq(groupPrograms.name, name)))
      .get();

    if (existing) {
      return c.json({ success: false, error: 'Program dengan nama ini sudah ada di grup' }, 400);
    }

    const id = uuidv4();
    const created = {
      id,
      groupId,
      name,
      description: description ?? null,
      budgetAllocation: roundedAllocation,
      isActive,
    };

    db.insert(groupPrograms).values(created).run();

    recordAuditLog({
      groupId,
      actorId: actor.id,
      action: 'CREATE_PROGRAM',
      entityType: 'PROGRAM',
      entityId: id,
      newValues: { name, budgetAllocation: roundedAllocation, isActive },
    });

    const fullRow = db.select().from(groupPrograms).where(eq(groupPrograms.id, id)).get();
    return c.json({
      success: true,
      programId: id,
      program: {
        ...fullRow,
        expenseTotal: 0,
        settlementTotal: 0,
        netSpent: 0,
        remainingBudget: roundedAllocation,
        utilizationPct: 0,
        txCount: 0,
      },
    });
  }
);

// PATCH /api/groups/:groupId/programs/:programId - Update program (GROUP_MANAGER)
programsRouter.patch(
  '/:groupId/programs/:programId',
  requireGroupAccess('GROUP_MANAGER'),
  zValidator('json', updateProgramSchema, zodErrorHook),
  async (c) => {
    const actor = c.get('user');
    const groupId = c.req.param('groupId');
    const programId = c.req.param('programId');
    const group = c.get('group') as FinancialGroup;
    if (isMainGroup(group)) {
      return c.json({ success: false, error: 'Program dan pagu anggaran dikelola pada Sub-Grup' }, 400);
    }
    const updates = c.req.valid('json');

    const current = db
      .select()
      .from(groupPrograms)
      .where(and(eq(groupPrograms.id, programId), eq(groupPrograms.groupId, groupId)))
      .get();

    if (!current) {
      return c.json({ success: false, error: 'Program tidak ditemukan pada grup ini' }, 404);
    }

    if (updates.name && updates.name !== current.name) {
      const dup = db
        .select({ id: groupPrograms.id })
        .from(groupPrograms)
        .where(and(eq(groupPrograms.groupId, groupId), eq(groupPrograms.name, updates.name)))
        .get();
      if (dup) {
        return c.json({ success: false, error: 'Program dengan nama ini sudah ada di grup' }, 400);
      }
    }

    const setValues: Record<string, unknown> = {};
    if (updates.name !== undefined) setValues.name = updates.name;
    if (updates.description !== undefined) setValues.description = updates.description;
    if (updates.budgetAllocation !== undefined) {
      setValues.budgetAllocation = roundForCurrency(updates.budgetAllocation, group.currency);
    }
    if (updates.isActive !== undefined) setValues.isActive = updates.isActive;

    if (Object.keys(setValues).length > 0) {
      db.update(groupPrograms)
        .set(setValues)
        .where(and(eq(groupPrograms.id, programId), eq(groupPrograms.groupId, groupId)))
        .run();
    }

    const updated = db
      .select()
      .from(groupPrograms)
      .where(and(eq(groupPrograms.id, programId), eq(groupPrograms.groupId, groupId)))
      .get();

    recordAuditLog({
      groupId,
      actorId: actor.id,
      action: 'UPDATE_PROGRAM',
      entityType: 'PROGRAM',
      entityId: programId,
      oldValues: {
        name: current.name,
        description: current.description,
        budgetAllocation: current.budgetAllocation,
        isActive: current.isActive,
      },
      newValues: setValues,
    });

    return c.json({ success: true, program: updated });
  }
);

// DELETE /api/groups/:groupId/programs/:programId - Delete program (GROUP_MANAGER)
programsRouter.delete(
  '/:groupId/programs/:programId',
  requireGroupAccess('GROUP_MANAGER'),
  async (c) => {
    const actor = c.get('user');
    const groupId = c.req.param('groupId');
    const programId = c.req.param('programId');
    const group = c.get('group') as FinancialGroup;
    if (isMainGroup(group)) {
      return c.json({ success: false, error: 'Program dan pagu anggaran dikelola pada Sub-Grup' }, 400);
    }

    const current = db
      .select()
      .from(groupPrograms)
      .where(and(eq(groupPrograms.id, programId), eq(groupPrograms.groupId, groupId)))
      .get();

    if (!current) {
      return c.json({ success: false, error: 'Program tidak ditemukan pada grup ini' }, 404);
    }

    db.delete(groupPrograms)
      .where(and(eq(groupPrograms.id, programId), eq(groupPrograms.groupId, groupId)))
      .run();

    recordAuditLog({
      groupId,
      actorId: actor.id,
      action: 'DELETE_PROGRAM',
      entityType: 'PROGRAM',
      entityId: programId,
      oldValues: { name: current.name, budgetAllocation: current.budgetAllocation },
    });

    return c.json({ success: true, message: 'Program berhasil dihapus' });
  }
);
