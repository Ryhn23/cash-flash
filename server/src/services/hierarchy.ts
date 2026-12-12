import { eq, and, asc } from 'drizzle-orm';
import { db } from '../db/index.js';
import { financialGroups, groupMembers, type FinancialGroup, type User } from '../db/schema.js';
import type { GroupRole } from '../types/env.js';

export const ROLE_HIERARCHY: Record<GroupRole, number> = {
  GROUP_MANAGER: 3,
  EDITOR: 2,
  VIEWER: 1,
};

export function isMainGroup(group: Pick<FinancialGroup, 'groupType'>): boolean {
  return group.groupType === 'MAIN';
}

export function isSubGroup(group: Pick<FinancialGroup, 'groupType' | 'parentId'>): boolean {
  return group.groupType === 'SUB' && Boolean(group.parentId);
}

/**
 * Returns the group ID that owns the shared Cash Accounts and Funding Sources.
 * For a SUB group with a parent Main Group, this is `parentId`.
 * For MAIN or legacy standalone groups, this is `group.id`.
 */
export function getTreasuryGroupId(group: Pick<FinancialGroup, 'id' | 'parentId'>): string {
  return group.parentId || group.id;
}

export function getChildSubGroups(mainGroupId: string): FinancialGroup[] {
  return db
    .select()
    .from(financialGroups)
    .where(eq(financialGroups.parentId, mainGroupId))
    .orderBy(asc(financialGroups.createdAt))
    .all();
}

export function getChildSubGroupIds(mainGroupId: string): string[] {
  return db
    .select({ id: financialGroups.id })
    .from(financialGroups)
    .where(eq(financialGroups.parentId, mainGroupId))
    .all()
    .map((r) => r.id);
}

export function getGroupHierarchyIds(group: Pick<FinancialGroup, 'id' | 'groupType'>): string[] {
  if (group.groupType === 'MAIN') {
    return [group.id, ...getChildSubGroupIds(group.id)];
  }
  return [group.id];
}

export function getUserEffectiveGroupRole(
  user: Pick<User, 'id' | 'systemRole'>,
  group: Pick<FinancialGroup, 'id' | 'parentId'>
): { role: GroupRole; scope: 'DIRECT' | 'INHERITED' } | null {
  if (user.systemRole === 'SUPER_ADMIN') {
    return { role: 'GROUP_MANAGER', scope: 'DIRECT' };
  }

  const direct = db
    .select({ groupRole: groupMembers.groupRole })
    .from(groupMembers)
    .where(and(eq(groupMembers.groupId, group.id), eq(groupMembers.userId, user.id)))
    .get();

  let inherited: { groupRole: string } | undefined;
  if (group.parentId) {
    inherited = db
      .select({ groupRole: groupMembers.groupRole })
      .from(groupMembers)
      .where(and(eq(groupMembers.groupId, group.parentId), eq(groupMembers.userId, user.id)))
      .get();
  }

  if (!direct && !inherited) return null;

  const directRole = direct?.groupRole as GroupRole | undefined;
  const inheritedRole = inherited?.groupRole as GroupRole | undefined;

  if (directRole && inheritedRole) {
    return ROLE_HIERARCHY[directRole] >= ROLE_HIERARCHY[inheritedRole]
      ? { role: directRole, scope: 'DIRECT' }
      : { role: inheritedRole, scope: 'INHERITED' };
  }
  if (directRole) return { role: directRole, scope: 'DIRECT' };
  return { role: inheritedRole!, scope: 'INHERITED' };
}
