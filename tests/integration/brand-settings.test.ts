import test from 'node:test';
import assert from 'node:assert/strict';
import { Hono } from 'hono';
import { settingsRouter, DEFAULT_BRAND_NAME } from '../../server/src/routes/settings.js';
import { db, initDb } from '../../server/src/db/index.js';
import { users, sessions, financialGroups, groupMembers, appSettings, auditLogs } from '../../server/src/db/schema.js';
import { hashPassword, hashToken, generateSessionToken, generateCsrfToken } from '../../server/src/utils/security.js';
import { eq } from 'drizzle-orm';
import { v4 as uuidv4 } from 'uuid';
import type { AppEnv } from '../../server/src/types/env.js';

initDb();

function createTestApp() {
  const app = new Hono<AppEnv>();
  app.route('/api/settings', settingsRouter);
  return app;
}

test('Brand Settings Integration Tests (Public GET, Manager/Admin PATCH, RBAC & Reset)', async () => {
  const app = createTestApp();

  const prevRow = db.select({ value: appSettings.value }).from(appSettings).where(eq(appSettings.key, 'brand_name')).get();
  const originalBrand = prevRow?.value || DEFAULT_BRAND_NAME;

  const managerId = uuidv4();
  const editorId = uuidv4();
  const groupId = uuidv4();
  const passwordHash = await hashPassword('Password123!');

  db.insert(users)
    .values([
      { id: managerId, name: 'Brand Manager', email: `mgr_${Date.now()}@test.com`, passwordHash, systemRole: 'USER', isActive: 1 },
      { id: editorId, name: 'Brand Editor', email: `edt_${Date.now()}@test.com`, passwordHash, systemRole: 'USER', isActive: 1 },
    ])
    .run();

  db.insert(financialGroups)
    .values({
      id: groupId,
      name: 'Brand Test Group',
      slug: `brand-grp-${Date.now()}`,
      createdBy: managerId,
    })
    .run();

  db.insert(groupMembers)
    .values([
      { id: uuidv4(), groupId, userId: managerId, groupRole: 'GROUP_MANAGER' },
      { id: uuidv4(), groupId, userId: editorId, groupRole: 'EDITOR' },
    ])
    .run();

  const mgrToken = generateSessionToken();
  const mgrCsrf = generateCsrfToken();
  const edtToken = generateSessionToken();
  const edtCsrf = generateCsrfToken();
  const expiresAt = new Date(Date.now() + 3600_000).toISOString();

  db.insert(sessions)
    .values([
      { id: uuidv4(), userId: managerId, tokenHash: hashToken(mgrToken), csrfToken: mgrCsrf, expiresAt },
      { id: uuidv4(), userId: editorId, tokenHash: hashToken(edtToken), csrfToken: edtCsrf, expiresAt },
    ])
    .run();

  try {
    // 1. Public GET works without auth
    const getRes = await app.request('/api/settings/brand');
    assert.equal(getRes.status, 200);
    const getJson = (await getRes.json()) as { success: boolean; brandName: string };
    assert.equal(getJson.success, true);
    assert.ok(getJson.brandName.length > 0);

    // 2. EDITOR is forbidden (403)
    const edtRes = await app.request('/api/settings/brand', {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Cookie: `nextcash_session=${edtToken}`,
        'x-csrf-token': edtCsrf,
      },
      body: JSON.stringify({ brandName: 'Kas Rahasia' }),
    });
    assert.equal(edtRes.status, 403);

    // 3. GROUP_MANAGER can update brand name
    const patchRes = await app.request('/api/settings/brand', {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Cookie: `nextcash_session=${mgrToken}`,
        'x-csrf-token': mgrCsrf,
      },
      body: JSON.stringify({ brandName: 'Kas <b>Safir</b> Pro' }),
    });
    assert.equal(patchRes.status, 200);
    const patchJson = (await patchRes.json()) as { success: boolean; brandName: string };
    assert.equal(patchJson.brandName, 'Kas Safir Pro');

    // 4. Subsequent GET returns persisted brand
    const getAfter = await app.request('/api/settings/brand');
    const getAfterJson = (await getAfter.json()) as { brandName: string };
    assert.equal(getAfterJson.brandName, 'Kas Safir Pro');
  } finally {
    // Restore original brand & clean up test entities
    db.insert(appSettings)
      .values({ key: 'brand_name', value: originalBrand, updatedAt: new Date().toISOString() })
      .onConflictDoUpdate({
        target: appSettings.key,
        set: { value: originalBrand, updatedAt: new Date().toISOString() },
      })
      .run();
    db.delete(auditLogs).where(eq(auditLogs.actorId, managerId)).run();
    db.delete(financialGroups).where(eq(financialGroups.id, groupId)).run();
    db.delete(users).where(eq(users.id, managerId)).run();
    db.delete(users).where(eq(users.id, editorId)).run();
  }
});
