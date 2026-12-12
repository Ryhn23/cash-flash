import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { eq, and, desc, inArray } from 'drizzle-orm';
import { v4 as uuidv4 } from 'uuid';
import fs from 'node:fs';
import { db } from '../db/index.js';
import {
  financialGroups,
  groupMembers,
  groupCategories,
  groupUnits,
  cashAccounts,
  groupDocuments,
  users,
  transactions,
  type FinancialGroup,
} from '../db/schema.js';
import { stripHtml } from '../utils/security.js';
import { SUPPORTED_CURRENCIES, roundForCurrency, normalizeCurrency } from '../utils/currency.js';
import { authMiddleware } from '../middleware/auth.js';
import { csrfProtection } from '../middleware/csrf.js';
import { requireSuperAdmin, requireGroupAccess } from '../middleware/rbac.js';
import { recordAuditLog } from '../services/audit.js';
import { safeDeletePhysicalFileIfUnused } from '../services/documents.js';
import { recalculateGroupAnomalies } from '../services/anomaly.js';
import { getChildSubGroups, getChildSubGroupIds, ROLE_HIERARCHY } from '../services/hierarchy.js';
import type { AppEnv, GroupRole } from '../types/env.js';

export const groupsRouter = new Hono<AppEnv>();

groupsRouter.use('*', authMiddleware, csrfProtection);

const DEFAULT_UNITS = ['Unit', 'Paket', 'Pcs', 'Lusin', 'Liter', 'Kg'];

// Schema for group creation
const createGroupSchema = z.object({
  name: z.string().trim().min(3, 'Nama grup minimal 3 karakter').transform(stripHtml),
  slug: z
    .string()
    .trim()
    .min(2)
    .regex(/^[a-z0-9-]+$/, 'Slug hanya boleh huruf kecil, angka, dan tanda hubung')
    .transform((val) => stripHtml(val).toLowerCase()),
  description: z.string().trim().optional().transform((val) => (val ? stripHtml(val) : '')),
  groupType: z.enum(['MAIN', 'SUB']).optional(),
  parentId: z.string().uuid().nullable().optional(),
  currency: z.enum(SUPPORTED_CURRENCIES).default('IDR'),
  budgetLimit: z.number().finite().min(0).default(0),
});

// GET /api/groups - List all groups user has access to
groupsRouter.get('/', async (c) => {
  const user = c.get('user');

  const allGroups = db.select().from(financialGroups).orderBy(desc(financialGroups.createdAt)).all();
  const groupById = new Map(allGroups.map((g) => [g.id, g]));
  const childrenByParent = new Map<string, FinancialGroup[]>();
  for (const g of allGroups) {
    if (g.parentId) {
      const arr = childrenByParent.get(g.parentId) || [];
      arr.push(g);
      childrenByParent.set(g.parentId, arr);
    }
  }

  const formatGroupItem = (
    g: FinancialGroup,
    userRole: string,
    accessScope: 'DIRECT' | 'INHERITED'
  ) => {
    const memberCount = db
      .select({ count: groupMembers.id })
      .from(groupMembers)
      .where(eq(groupMembers.groupId, g.id))
      .all().length;

    const txCount = db
      .select({ count: transactions.id })
      .from(transactions)
      .where(eq(transactions.groupId, g.id))
      .all().length;

    const parent = g.parentId ? groupById.get(g.parentId) : undefined;
    const subGroupCount = (childrenByParent.get(g.id) || []).length;

    return {
      ...g,
      parentName: parent?.name || null,
      subGroupCount,
      userRole,
      accessScope,
      memberCount,
      transactionCount: txCount,
    };
  };

  let list: Array<ReturnType<typeof formatGroupItem>> = [];

  if (user.systemRole === 'SUPER_ADMIN') {
    list = allGroups.map((g) => formatGroupItem(g, 'GROUP_MANAGER', 'DIRECT'));
  } else {
    const memberships = db
      .select({
        groupId: groupMembers.groupId,
        role: groupMembers.groupRole,
      })
      .from(groupMembers)
      .where(eq(groupMembers.userId, user.id))
      .all();

    const effectiveMap = new Map<string, { group: FinancialGroup; role: GroupRole; scope: 'DIRECT' | 'INHERITED' }>();

    for (const m of memberships) {
      const g = groupById.get(m.groupId);
      if (!g) continue;
      const role = m.role as GroupRole;
      const existing = effectiveMap.get(g.id);
      if (!existing || ROLE_HIERARCHY[role] > ROLE_HIERARCHY[existing.role]) {
        effectiveMap.set(g.id, { group: g, role, scope: 'DIRECT' });
      }
      // If user is assigned to a MAIN group, inherit access to all its SUB groups
      if (g.groupType === 'MAIN') {
        const subs = childrenByParent.get(g.id) || [];
        for (const sub of subs) {
          const existingSub = effectiveMap.get(sub.id);
          if (!existingSub || ROLE_HIERARCHY[role] > ROLE_HIERARCHY[existingSub.role]) {
            effectiveMap.set(sub.id, { group: sub, role, scope: 'INHERITED' });
          }
        }
      }
    }

    list = Array.from(effectiveMap.values()).map((entry) =>
      formatGroupItem(entry.group, entry.role, entry.scope)
    );
  }

  return c.json({ success: true, groups: list });
});

// POST /api/groups - Create MAIN group (SUPER_ADMIN) or SUB group (SUPER_ADMIN or parent MAIN GROUP_MANAGER)
groupsRouter.post('/', zValidator('json', createGroupSchema), async (c) => {
  const actor = c.get('user');
  const { name, slug, description, groupType: requestedType, parentId, currency, budgetLimit } = c.req.valid('json');

  let finalGroupType: 'MAIN' | 'SUB' = requestedType || (parentId ? 'SUB' : 'SUB');
  let finalParentId: string | null = parentId || null;
  let finalCurrency = currency;

  if (finalParentId) {
    const parentGroup = db
      .select()
      .from(financialGroups)
      .where(eq(financialGroups.id, finalParentId))
      .get();
    if (!parentGroup || parentGroup.groupType !== 'MAIN') {
      return c.json({ success: false, error: 'Grup Utama induk tidak ditemukan' }, 400);
    }
    if (actor.systemRole !== 'SUPER_ADMIN') {
      const parentMember = db
        .select({ groupRole: groupMembers.groupRole })
        .from(groupMembers)
        .where(and(eq(groupMembers.groupId, finalParentId), eq(groupMembers.userId, actor.id)))
        .get();
      if (!parentMember || parentMember.groupRole !== 'GROUP_MANAGER') {
        return c.json({ success: false, error: 'Akses ditolak: Hanya Super Admin atau Pengelola Grup Utama yang dapat membuat Sub-Grup' }, 403);
      }
    }
    finalGroupType = 'SUB';
    finalCurrency = normalizeCurrency(parentGroup.currency);
  } else {
    if (actor.systemRole !== 'SUPER_ADMIN') {
      return c.json({ success: false, error: 'Akses ditolak: Membutuhkan hak akses Super Admin' }, 403);
    }
    if (requestedType === 'SUB') {
      return c.json({ success: false, error: 'Sub-Grup wajib memilih Grup Utama induk' }, 400);
    }
  }

  const normalizedBudget = roundForCurrency(budgetLimit, finalCurrency);

  const existingSlug = db.select().from(financialGroups).where(eq(financialGroups.slug, slug)).get();
  if (existingSlug) {
    return c.json({ success: false, error: 'Slug sudah digunakan oleh grup lain' }, 400);
  }

  const groupId = uuidv4();

  db.transaction((tx) => {
    // 1. Insert group
    tx.insert(financialGroups)
      .values({
        id: groupId,
        name,
        slug,
        description,
        groupType: finalGroupType,
        parentId: finalParentId,
        currency: finalCurrency,
        budgetLimit: normalizedBudget,
        createdBy: actor.id,
      })
      .run();

    // 2. Assign creator as GROUP_MANAGER (only needed directly if not inherited, or harmless as direct manager)
    tx.insert(groupMembers)
      .values({
        id: uuidv4(),
        groupId,
        userId: actor.id,
        groupRole: 'GROUP_MANAGER',
      })
      .run();

    // 3. Populate default units
    for (const u of DEFAULT_UNITS) {
      tx.insert(groupUnits)
        .values({
          id: uuidv4(),
          groupId,
          name: u,
        })
        .run();
    }

    // 4. Populate default cash account ONLY for MAIN / standalone groups (SUB groups use parent Main Group accounts)
    if (!finalParentId) {
      tx.insert(cashAccounts)
        .values({
          id: uuidv4(),
          groupId,
          name: 'Kas Utama',
          accountType: 'CASH',
          initialBalance: 0,
          isDefault: 1,
        })
        .run();
    }
  });

  recordAuditLog({
    groupId,
    actorId: actor.id,
    action: 'CREATE_GROUP',
    entityType: 'GROUP',
    entityId: groupId,
    newValues: { name, slug, groupType: finalGroupType, parentId: finalParentId, currency: finalCurrency, budgetLimit: normalizedBudget },
  });

  return c.json({ success: true, groupId });
});

// GET /api/groups/:groupId - Group details
groupsRouter.get('/:groupId', requireGroupAccess('VIEWER'), async (c) => {
  const group = c.get('group') as FinancialGroup;
  const userRole = c.get('groupRole');
  const parent = group.parentId
    ? db.select({ name: financialGroups.name }).from(financialGroups).where(eq(financialGroups.id, group.parentId)).get()
    : undefined;
  const subGroups = group.groupType === 'MAIN' ? getChildSubGroups(group.id) : [];

  return c.json({
    success: true,
    group: {
      ...group,
      parentName: parent?.name || null,
      subGroupCount: subGroups.length,
      userRole,
    },
  });
});

// PATCH /api/groups/:groupId - Update group settings (GROUP_MANAGER / SUPER_ADMIN)
groupsRouter.patch(
  '/:groupId',
  requireGroupAccess('GROUP_MANAGER'),
  zValidator(
    'json',
    z.object({
      name: z.string().trim().min(2).transform(stripHtml).optional(),
      slug: z
        .string()
        .trim()
        .min(2)
        .regex(/^[a-z0-9-]+$/, 'Slug hanya boleh huruf kecil, angka, dan tanda hubung')
        .transform((val) => stripHtml(val).toLowerCase())
        .optional(),
      description: z.string().trim().transform(stripHtml).optional(),
      currency: z.enum(SUPPORTED_CURRENCIES).optional(),
      budgetLimit: z.number().finite().min(0).optional(),
      approvalEnabled: z.number().int().min(0).max(1).optional(),
      approvalThreshold: z.number().finite().min(0).optional(),
      isArchived: z.number().int().min(0).max(1).optional(),
    })
  ),
  async (c) => {
    const actor = c.get('user');
    const groupId = c.req.param('groupId');
    const updates = c.req.valid('json');

    const group = db.select().from(financialGroups).where(eq(financialGroups.id, groupId)).get();
    if (!group) return c.json({ success: false, error: 'Grup tidak ditemukan' }, 404);

    if (updates.slug && updates.slug !== group.slug) {
      const existing = db.select().from(financialGroups).where(eq(financialGroups.slug, updates.slug)).get();
      if (existing) {
        return c.json({ success: false, error: 'Slug sudah digunakan oleh grup lain' }, 400);
      }
    }

    // Sub-Groups inherit currency from parent Main Group
    if (group.parentId && updates.currency && updates.currency !== group.currency) {
      return c.json(
        { success: false, error: 'Mata uang Sub-Grup mengikuti Grup Utama dan tidak dapat diubah terpisah' },
        400
      );
    }

    const targetCurrency = normalizeCurrency(updates.currency || group.currency);
    const sanitizedUpdates = {
      ...updates,
      ...(updates.budgetLimit !== undefined
        ? { budgetLimit: roundForCurrency(updates.budgetLimit, targetCurrency) }
        : {}),
      ...(updates.approvalThreshold !== undefined
        ? { approvalThreshold: roundForCurrency(updates.approvalThreshold, targetCurrency) }
        : {}),
    };

    db.transaction((tx) => {
      tx.update(financialGroups).set(sanitizedUpdates).where(eq(financialGroups.id, groupId)).run();
      if (group.groupType === 'MAIN' && updates.currency && updates.currency !== group.currency) {
        tx.update(financialGroups)
          .set({ currency: targetCurrency })
          .where(eq(financialGroups.parentId, groupId))
          .run();
      }
    });

    recordAuditLog({
      groupId,
      actorId: actor.id,
      action: 'UPDATE_GROUP',
      entityType: 'GROUP',
      entityId: groupId,
      oldValues: {
        name: group.name,
        slug: group.slug,
        currency: group.currency,
        budgetLimit: group.budgetLimit,
        approvalEnabled: group.approvalEnabled,
        approvalThreshold: group.approvalThreshold,
        isArchived: group.isArchived,
      },
      newValues: sanitizedUpdates,
    });

    return c.json({ success: true, message: 'Pengaturan grup berhasil diperbarui' });
  }
);

// DELETE /api/groups/:groupId - Permanently delete financial group (SUPER_ADMIN only)
groupsRouter.delete('/:groupId', requireSuperAdmin, async (c) => {
  const actor = c.get('user');
  const groupId = c.req.param('groupId');

  const group = db.select().from(financialGroups).where(eq(financialGroups.id, groupId)).get();
  if (!group) {
    return c.json({ success: false, error: 'Grup keuangan tidak ditemukan' }, 404);
  }

  if (group.groupType === 'MAIN') {
    const childIds = getChildSubGroupIds(groupId);
    if (childIds.length > 0) {
      return c.json(
        { success: false, error: 'Grup utama tidak dapat dihapus selama masih memiliki sub-grup aktif' },
        400
      );
    }
  }

  try {
    // 1. Collect associated uploaded receipt files before DB cascade delete
    const groupTxs = db
      .select({ receiptPath: transactions.receiptPath })
      .from(transactions)
      .where(eq(transactions.groupId, groupId))
      .all();

    const groupDocs = db
      .select({ filePath: groupDocuments.filePath })
      .from(groupDocuments)
      .where(eq(groupDocuments.groupId, groupId))
      .all();

    const filesToDelete = new Set<string>();
    for (const tx of groupTxs) {
      if (tx.receiptPath) filesToDelete.add(tx.receiptPath);
    }
    for (const doc of groupDocs) {
      if (doc.filePath) filesToDelete.add(doc.filePath);
    }

    // 2. Cascade delete from database first
    db.transaction((tx) => {
      tx.delete(financialGroups).where(eq(financialGroups.id, groupId)).run();
    });

    // 3. Safely delete physical files only if no other group references them
    for (const fileRef of filesToDelete) {
      safeDeletePhysicalFileIfUnused(fileRef);
    }

    // Record audit log with groupId: null so it survives in global audit logs
    recordAuditLog({
      groupId: null,
      actorId: actor.id,
      action: 'DELETE_GROUP',
      entityType: 'GROUP',
      entityId: groupId,
      oldValues: { name: group.name, slug: group.slug, budgetLimit: group.budgetLimit },
    });

    return c.json({ success: true, message: 'Grup keuangan beserta seluruh data terkait berhasil dihapus secara permanen' });
  } catch (err) {
    console.error('[Groups] Failed to delete group:', err);
    return c.json({ success: false, error: 'Gagal menghapus grup keuangan' }, 500);
  }
});

// GET /api/groups/:groupId/members
groupsRouter.get('/:groupId/members', requireGroupAccess('VIEWER'), async (c) => {
  const groupId = c.req.param('groupId');
  const group = c.get('group') as FinancialGroup;

  const members = db
    .select({
      id: groupMembers.id,
      userId: groupMembers.userId,
      groupRole: groupMembers.groupRole,
      joinedAt: groupMembers.joinedAt,
      name: users.name,
      email: users.email,
    })
    .from(groupMembers)
    .innerJoin(users, eq(groupMembers.userId, users.id))
    .where(eq(groupMembers.groupId, groupId))
    .all();

  let inheritedMembers: Array<{
    id: string;
    userId: string;
    groupRole: string;
    joinedAt: string;
    name: string;
    email: string;
    inherited: boolean;
  }> = [];

  if (group.parentId) {
    const directUserIds = new Set(members.map((m) => m.userId));
    const parentMembers = db
      .select({
        id: groupMembers.id,
        userId: groupMembers.userId,
        groupRole: groupMembers.groupRole,
        joinedAt: groupMembers.joinedAt,
        name: users.name,
        email: users.email,
      })
      .from(groupMembers)
      .innerJoin(users, eq(groupMembers.userId, users.id))
      .where(eq(groupMembers.groupId, group.parentId))
      .all();

    inheritedMembers = parentMembers
      .filter((pm) => !directUserIds.has(pm.userId))
      .map((pm) => ({ ...pm, inherited: true }));
  }

  return c.json({ success: true, members, inheritedMembers });
});

// POST /api/groups/:groupId/members - Add member (GROUP_MANAGER)
groupsRouter.post(
  '/:groupId/members',
  requireGroupAccess('GROUP_MANAGER'),
  zValidator(
    'json',
    z.object({
      userId: z.string().uuid(),
      groupRole: z.enum(['GROUP_MANAGER', 'EDITOR', 'VIEWER']),
    })
  ),
  async (c) => {
    const actor = c.get('user');
    const groupId = c.req.param('groupId');
    const { userId, groupRole } = c.req.valid('json');

    const targetUser = db.select().from(users).where(eq(users.id, userId)).get();
    if (!targetUser) {
      return c.json({ success: false, error: 'Pengguna tidak ditemukan' }, 404);
    }

    const existingMember = db
      .select()
      .from(groupMembers)
      .where(and(eq(groupMembers.groupId, groupId), eq(groupMembers.userId, userId)))
      .get();

    if (existingMember) {
      return c.json({ success: false, error: 'Pengguna sudah menjadi anggota grup ini' }, 400);
    }

    const memberId = uuidv4();
    db.insert(groupMembers)
      .values({
        id: memberId,
        groupId,
        userId,
        groupRole,
      })
      .run();

    recordAuditLog({
      groupId,
      actorId: actor.id,
      action: 'ADD_GROUP_MEMBER',
      entityType: 'MEMBER',
      entityId: memberId,
      newValues: { userId, userEmail: targetUser.email, groupRole },
    });

    return c.json({ success: true, memberId });
  }
);

// PATCH /api/groups/:groupId/members/:userId - Update member role (GROUP_MANAGER)
groupsRouter.patch(
  '/:groupId/members/:userId',
  requireGroupAccess('GROUP_MANAGER'),
  zValidator(
    'json',
    z.object({
      groupRole: z.enum(['GROUP_MANAGER', 'EDITOR', 'VIEWER']),
    })
  ),
  async (c) => {
    const actor = c.get('user');
    const groupId = c.req.param('groupId');
    const targetUserId = c.req.param('userId');
    const { groupRole } = c.req.valid('json');

    const membership = db
      .select()
      .from(groupMembers)
      .where(and(eq(groupMembers.groupId, groupId), eq(groupMembers.userId, targetUserId)))
      .get();

    if (!membership) {
      return c.json({ success: false, error: 'Anggota tidak ditemukan dalam grup ini' }, 404);
    }

    if (actor.systemRole !== 'SUPER_ADMIN' && actor.id === targetUserId && groupRole !== 'GROUP_MANAGER') {
      return c.json({ success: false, error: 'Tidak dapat menurunkan peran Anda sendiri di grup ini' }, 400);
    }

    if (membership.groupRole === 'GROUP_MANAGER' && groupRole !== 'GROUP_MANAGER') {
      const managerCount = db
        .select({ id: groupMembers.id })
        .from(groupMembers)
        .where(and(eq(groupMembers.groupId, groupId), eq(groupMembers.groupRole, 'GROUP_MANAGER')))
        .all().length;
      if (managerCount <= 1) {
        return c.json({ success: false, error: 'Grup harus memiliki minimal satu Pengelola Grup' }, 400);
      }
    }

    db.update(groupMembers)
      .set({ groupRole })
      .where(and(eq(groupMembers.groupId, groupId), eq(groupMembers.userId, targetUserId)))
      .run();

    recordAuditLog({
      groupId,
      actorId: actor.id,
      action: 'UPDATE_MEMBER_ROLE',
      entityType: 'MEMBER',
      entityId: targetUserId,
      oldValues: { groupRole: membership.groupRole },
      newValues: { groupRole },
    });

    return c.json({ success: true, message: 'Peran anggota berhasil diperbarui' });
  }
);

// DELETE /api/groups/:groupId/members/:userId - Remove member (GROUP_MANAGER)
groupsRouter.delete('/:groupId/members/:userId', requireGroupAccess('GROUP_MANAGER'), async (c) => {
  const actor = c.get('user');
  const groupId = c.req.param('groupId');
  const targetUserId = c.req.param('userId');

  const membership = db
    .select()
    .from(groupMembers)
    .where(and(eq(groupMembers.groupId, groupId), eq(groupMembers.userId, targetUserId)))
    .get();

  if (!membership) {
    return c.json({ success: false, error: 'Anggota tidak ditemukan dalam grup ini' }, 404);
  }

  if (actor.systemRole !== 'SUPER_ADMIN' && actor.id === targetUserId) {
    return c.json({ success: false, error: 'Tidak dapat mengeluarkan diri Anda sendiri dari grup ini' }, 400);
  }

  if (membership.groupRole === 'GROUP_MANAGER') {
    const managerCount = db
      .select({ id: groupMembers.id })
      .from(groupMembers)
      .where(and(eq(groupMembers.groupId, groupId), eq(groupMembers.groupRole, 'GROUP_MANAGER')))
      .all().length;
    if (managerCount <= 1) {
      return c.json({ success: false, error: 'Grup harus memiliki minimal satu Pengelola Grup' }, 400);
    }
  }

  db.delete(groupMembers)
    .where(and(eq(groupMembers.groupId, groupId), eq(groupMembers.userId, targetUserId)))
    .run();

  recordAuditLog({
    groupId,
    actorId: actor.id,
    action: 'REMOVE_MEMBER',
    entityType: 'MEMBER',
    entityId: targetUserId,
    oldValues: { groupRole: membership.groupRole },
  });

  return c.json({ success: true, message: 'Anggota berhasil dikeluarkan dari grup' });
});

// GET /api/groups/:groupId/categories
groupsRouter.get('/:groupId/categories', requireGroupAccess('VIEWER'), async (c) => {
  const groupId = c.req.param('groupId');
  const categories = db.select().from(groupCategories).where(eq(groupCategories.groupId, groupId)).all();
  return c.json({ success: true, categories });
});

// POST /api/groups/:groupId/categories - Create category (GROUP_MANAGER)
groupsRouter.post(
  '/:groupId/categories',
  requireGroupAccess('GROUP_MANAGER'),
  zValidator(
    'json',
    z.object({
      name: z.string().trim().min(1, 'Nama kategori wajib diisi').max(80, 'Nama kategori maksimal 80 karakter').transform(stripHtml),
      type: z.enum(['EXPENSE', 'INCOME']).default('EXPENSE'),
      budgetAllocation: z.number().finite().min(0).default(0),
    })
  ),
  async (c) => {
    const actor = c.get('user');
    const groupId = c.req.param('groupId');
    const group = c.get('group') as FinancialGroup;
    const { name, type, budgetAllocation } = c.req.valid('json');
    const roundedAllocation = roundForCurrency(budgetAllocation, group.currency);

    const existing = db
      .select()
      .from(groupCategories)
      .where(and(eq(groupCategories.groupId, groupId), eq(groupCategories.name, name)))
      .get();

    if (existing) {
      return c.json({ success: false, error: 'Kategori dengan nama ini sudah ada di grup' }, 400);
    }

    const id = uuidv4();
    const createdCategory = {
      id,
      groupId,
      name,
      type,
      budgetAllocation: roundedAllocation,
    };

    db.insert(groupCategories).values(createdCategory).run();

    recordAuditLog({
      groupId,
      actorId: actor.id,
      action: 'CREATE_CATEGORY',
      entityType: 'CATEGORY',
      entityId: id,
      newValues: { name, type, budgetAllocation: roundedAllocation },
    });

    return c.json({ success: true, categoryId: id, category: createdCategory });
  }
);

// PATCH /api/groups/:groupId/categories/:categoryId - Update category (GROUP_MANAGER)
groupsRouter.patch(
  '/:groupId/categories/:categoryId',
  requireGroupAccess('GROUP_MANAGER'),
  zValidator(
    'json',
    z.object({
      name: z.string().trim().min(1, 'Nama kategori wajib diisi').max(80, 'Nama kategori maksimal 80 karakter').transform(stripHtml).optional(),
      type: z.enum(['EXPENSE', 'INCOME']).optional(),
      budgetAllocation: z.number().finite().min(0).optional(),
    })
  ),
  async (c) => {
    const actor = c.get('user');
    const groupId = c.req.param('groupId');
    const categoryId = c.req.param('categoryId');
    const group = c.get('group') as FinancialGroup;
    const updates = c.req.valid('json');

    const current = db
      .select()
      .from(groupCategories)
      .where(and(eq(groupCategories.id, categoryId), eq(groupCategories.groupId, groupId)))
      .get();

    if (!current) {
      return c.json({ success: false, error: 'Kategori tidak ditemukan pada grup ini' }, 404);
    }

    if (updates.name && updates.name !== current.name) {
      const duplicate = db
        .select({ id: groupCategories.id })
        .from(groupCategories)
        .where(and(eq(groupCategories.groupId, groupId), eq(groupCategories.name, updates.name)))
        .get();
      if (duplicate) {
        return c.json({ success: false, error: 'Kategori dengan nama ini sudah ada di grup' }, 400);
      }
    }

    const setValues: Record<string, unknown> = {};
    if (updates.name !== undefined) setValues.name = updates.name;
    if (updates.type !== undefined) setValues.type = updates.type;
    if (updates.budgetAllocation !== undefined) {
      setValues.budgetAllocation = roundForCurrency(updates.budgetAllocation, group.currency);
    }

    if (Object.keys(setValues).length > 0) {
      db.update(groupCategories)
        .set(setValues)
        .where(and(eq(groupCategories.id, categoryId), eq(groupCategories.groupId, groupId)))
        .run();
    }

    const updated = db
      .select()
      .from(groupCategories)
      .where(and(eq(groupCategories.id, categoryId), eq(groupCategories.groupId, groupId)))
      .get();

    recordAuditLog({
      groupId,
      actorId: actor.id,
      action: 'UPDATE_CATEGORY',
      entityType: 'CATEGORY',
      entityId: categoryId,
      oldValues: { name: current.name, type: current.type, budgetAllocation: current.budgetAllocation },
      newValues: setValues,
    });

    return c.json({ success: true, category: updated });
  }
);

// DELETE /api/groups/:groupId/categories/:categoryId - Delete category (GROUP_MANAGER)
groupsRouter.delete(
  '/:groupId/categories/:categoryId',
  requireGroupAccess('GROUP_MANAGER'),
  async (c) => {
    const actor = c.get('user');
    const groupId = c.req.param('groupId');
    const categoryId = c.req.param('categoryId');

    const current = db
      .select()
      .from(groupCategories)
      .where(and(eq(groupCategories.id, categoryId), eq(groupCategories.groupId, groupId)))
      .get();

    if (!current) {
      return c.json({ success: false, error: 'Kategori tidak ditemukan pada grup ini' }, 404);
    }

    const affectedTxs = db
      .select({ txDate: transactions.txDate })
      .from(transactions)
      .where(and(eq(transactions.groupId, groupId), eq(transactions.categoryId, categoryId)))
      .all();

    db.delete(groupCategories)
      .where(and(eq(groupCategories.id, categoryId), eq(groupCategories.groupId, groupId)))
      .run();

    if (affectedTxs.length > 0) {
      const affectedDates = Array.from(new Set(affectedTxs.map((t) => t.txDate)));
      recalculateGroupAnomalies(groupId, affectedDates);
    }

    recordAuditLog({
      groupId,
      actorId: actor.id,
      action: 'DELETE_CATEGORY',
      entityType: 'CATEGORY',
      entityId: categoryId,
      oldValues: { name: current.name, type: current.type, budgetAllocation: current.budgetAllocation },
    });

    return c.json({ success: true, message: 'Kategori berhasil dihapus' });
  }
);

// GET /api/groups/:groupId/units
groupsRouter.get('/:groupId/units', requireGroupAccess('VIEWER'), async (c) => {
  const groupId = c.req.param('groupId');
  const units = db.select().from(groupUnits).where(eq(groupUnits.groupId, groupId)).all();
  return c.json({ success: true, units: units.map((u) => u.name) });
});

// POST /api/groups/:groupId/units - Add custom unit (GROUP_MANAGER)
groupsRouter.post(
  '/:groupId/units',
  requireGroupAccess('GROUP_MANAGER'),
  zValidator(
    'json',
    z.object({
      name: z.string().trim().min(1).transform(stripHtml),
    })
  ),
  async (c) => {
    const groupId = c.req.param('groupId');
    const { name } = c.req.valid('json');

    const existing = db
      .select()
      .from(groupUnits)
      .where(and(eq(groupUnits.groupId, groupId), eq(groupUnits.name, name)))
      .get();

    if (!existing) {
      db.insert(groupUnits)
        .values({
          id: uuidv4(),
          groupId,
          name,
        })
        .run();
    }

    return c.json({ success: true, name });
  }
);
