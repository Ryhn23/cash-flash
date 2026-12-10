import test from 'node:test';
import assert from 'node:assert/strict';
import { Hono } from 'hono';
import { settingsRouter, DEFAULT_BRAND_NAME, DEFAULT_LOGIN_BG_URL } from '../../server/src/routes/settings.js';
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

const VALID_PNG_BYTES = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
]);

test('Brand & Login Appearance Settings Integration Tests', async () => {
  const app = createTestApp();
  assert.equal(DEFAULT_BRAND_NAME, 'NextCash');

  const adminId = uuidv4();
  const managerId = uuidv4();
  const editorId = uuidv4();
  const groupId = uuidv4();
  const passwordHash = await hashPassword('Password123!');

  db.insert(users)
    .values([
      { id: adminId, name: 'Brand SuperAdmin', email: `adm_${Date.now()}@test.com`, passwordHash, systemRole: 'SUPER_ADMIN', isActive: 1 },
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

  const adminToken = generateSessionToken();
  const adminCsrf = generateCsrfToken();
  const mgrToken = generateSessionToken();
  const mgrCsrf = generateCsrfToken();
  const edtToken = generateSessionToken();
  const edtCsrf = generateCsrfToken();
  const expiresAt = new Date(Date.now() + 3600_000).toISOString();

  db.insert(sessions)
    .values([
      { id: uuidv4(), userId: adminId, tokenHash: hashToken(adminToken), csrfToken: adminCsrf, expiresAt },
      { id: uuidv4(), userId: managerId, tokenHash: hashToken(mgrToken), csrfToken: mgrCsrf, expiresAt },
      { id: uuidv4(), userId: editorId, tokenHash: hashToken(edtToken), csrfToken: edtCsrf, expiresAt },
    ])
    .run();

  try {
    // 1. Public GET /brand returns NextCash
    const getRes = await app.request('/api/settings/brand');
    assert.equal(getRes.status, 200);
    const getJson = (await getRes.json()) as { success: boolean; brandName: string; organizationName: string };
    assert.equal(getJson.brandName, 'NextCash');

    // 1b. EDITOR & GROUP_MANAGER cannot update global organizationName (403); SUPER_ADMIN can (200)
    const edtOrgRes = await app.request('/api/settings/organization', {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Cookie: `nextcash_session=${edtToken}`,
        'x-csrf-token': edtCsrf,
      },
      body: JSON.stringify({ organizationName: 'Yayasan Test' }),
    });
    assert.equal(edtOrgRes.status, 403);

    const mgrOrgForbidden = await app.request('/api/settings/organization', {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Cookie: `nextcash_session=${mgrToken}`,
        'x-csrf-token': mgrCsrf,
      },
      body: JSON.stringify({ organizationName: 'Yayasan Test' }),
    });
    assert.equal(mgrOrgForbidden.status, 403);

    const adminOrgRes = await app.request('/api/settings/organization', {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Cookie: `nextcash_session=${adminToken}`,
        'x-csrf-token': adminCsrf,
      },
      body: JSON.stringify({ organizationName: '<b>Cinta Kasih Fatimah</b> Foundation' }),
    });
    assert.equal(adminOrgRes.status, 200);
    const adminOrgJson = (await adminOrgRes.json()) as { brandName: string; organizationName: string };
    assert.equal(adminOrgJson.brandName, 'NextCash');
    assert.equal(adminOrgJson.organizationName, 'Cinta Kasih Fatimah Foundation');

    // 2. Public GET /login-appearance returns default appearance
    const appRes = await app.request('/api/settings/login-appearance');
    assert.equal(appRes.status, 200);
    const appJson = (await appRes.json()) as { bgMode: string; bgUrl: string | null; blur: number; overlay: number };
    assert.equal(appJson.bgMode, 'default');
    assert.equal(appJson.bgUrl, DEFAULT_LOGIN_BG_URL);

    // 3. EDITOR & GROUP_MANAGER are forbidden from updating login appearance (403)
    const edtRes = await app.request('/api/settings/login-appearance', {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Cookie: `nextcash_session=${edtToken}`,
        'x-csrf-token': edtCsrf,
      },
      body: JSON.stringify({ bgMode: 'none' }),
    });
    assert.equal(edtRes.status, 403);

    const mgrResForbidden = await app.request('/api/settings/login-appearance', {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Cookie: `nextcash_session=${mgrToken}`,
        'x-csrf-token': mgrCsrf,
      },
      body: JSON.stringify({ bgMode: 'none' }),
    });
    assert.equal(mgrResForbidden.status, 403);

    // 4. SUPER_ADMIN can update blur/overlay/mode
    const patchRes = await app.request('/api/settings/login-appearance', {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Cookie: `nextcash_session=${adminToken}`,
        'x-csrf-token': adminCsrf,
      },
      body: JSON.stringify({ bgMode: 'default', blur: 12, overlay: 65 }),
    });
    assert.equal(patchRes.status, 200);
    const patchJson = (await patchRes.json()) as { blur: number; overlay: number };
    assert.equal(patchJson.blur, 12);
    assert.equal(patchJson.overlay, 65);

    // 5. Invalid file upload rejected (400)
    const badForm = new FormData();
    badForm.append('file', new File(['not-an-image'], 'fake.png', { type: 'image/png' }));
    const badUpload = await app.request('/api/settings/login-bg', {
      method: 'POST',
      headers: {
        Cookie: `nextcash_session=${adminToken}`,
        'x-csrf-token': adminCsrf,
      },
      body: badForm,
    });
    assert.equal(badUpload.status, 400);

    // 6. Valid PNG upload switches to custom mode & serves bytes
    const goodForm = new FormData();
    goodForm.append('file', new File([VALID_PNG_BYTES], 'bg.png', { type: 'image/png' }));
    const goodUpload = await app.request('/api/settings/login-bg', {
      method: 'POST',
      headers: {
        Cookie: `nextcash_session=${adminToken}`,
        'x-csrf-token': adminCsrf,
      },
      body: goodForm,
    });
    assert.equal(goodUpload.status, 200);
    const uploadJson = (await goodUpload.json()) as { bgMode: string; bgUrl: string };
    assert.equal(uploadJson.bgMode, 'custom');
    assert.ok(uploadJson.bgUrl.startsWith('/api/settings/login-bg/file'));

    const serveRes = await app.request('/api/settings/login-bg/file');
    assert.equal(serveRes.status, 200);

    // 7. Reset to default via DELETE /login-bg
    const delRes = await app.request('/api/settings/login-bg', {
      method: 'DELETE',
      headers: {
        Cookie: `nextcash_session=${adminToken}`,
        'x-csrf-token': adminCsrf,
      },
    });
    assert.equal(delRes.status, 200);
    const delJson = (await delRes.json()) as { bgMode: string; bgUrl: string };
    assert.equal(delJson.bgMode, 'default');
    assert.equal(delJson.bgUrl, DEFAULT_LOGIN_BG_URL);
  } finally {
    db.insert(appSettings)
      .values({ key: 'brand_name', value: DEFAULT_BRAND_NAME, updatedAt: new Date().toISOString() })
      .onConflictDoUpdate({
        target: appSettings.key,
        set: { value: DEFAULT_BRAND_NAME, updatedAt: new Date().toISOString() },
      })
      .run();
    db.insert(appSettings)
      .values({ key: 'organization_name', value: '', updatedAt: new Date().toISOString() })
      .onConflictDoUpdate({
        target: appSettings.key,
        set: { value: '', updatedAt: new Date().toISOString() },
      })
      .run();
    db.delete(auditLogs).where(eq(auditLogs.actorId, adminId)).run();
    db.delete(financialGroups).where(eq(financialGroups.id, groupId)).run();
    db.delete(users).where(eq(users.id, adminId)).run();
    db.delete(users).where(eq(users.id, managerId)).run();
    db.delete(users).where(eq(users.id, editorId)).run();
  }
});
