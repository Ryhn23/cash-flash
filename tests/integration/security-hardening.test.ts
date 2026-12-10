import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { Hono } from 'hono';
import { eq, and } from 'drizzle-orm';
import { v4 as uuidv4 } from 'uuid';
import { db, initDb } from '../../server/src/db/index.js';
import {
  users,
  sessions,
  financialGroups,
  groupMembers,
  groupCategories,
  groupDocuments,
  transactions,
  auditLogs,
} from '../../server/src/db/schema.js';
import { hashPassword, hashToken, generateSessionToken, generateCsrfToken } from '../../server/src/utils/security.js';
import { csrfProtection } from '../../server/src/middleware/csrf.js';
import { rateLimit, getClientIp } from '../../server/src/middleware/rate-limit.js';
import { authRouter } from '../../server/src/routes/auth.js';
import { usersRouter } from '../../server/src/routes/users.js';
import { groupsRouter } from '../../server/src/routes/groups.js';
import { transactionsRouter } from '../../server/src/routes/transactions.js';
import { excelRouter } from '../../server/src/routes/excel.js';
import { receiptsRouter } from '../../server/src/routes/receipts.js';
import { smartImportRouter } from '../../server/src/routes/smart-import.js';
import { saveUploadedReceiptWithMeta, getReceiptAbsolutePath } from '../../server/src/services/upload.js';
import type { AppEnv } from '../../server/src/types/env.js';

initDb();

function createSecurityApp() {
  const app = new Hono<AppEnv>();
  app.use('*', csrfProtection);
  app.route('/uploads', receiptsRouter);
  app.route('/api/auth', authRouter);
  app.route('/api/users', usersRouter);
  app.route('/api/groups', groupsRouter);
  app.route('/api/groups', transactionsRouter);
  app.route('/api/groups', excelRouter);
  app.route('/api/groups', smartImportRouter);
  return app;
}

test('Security Hardening Regression Suite (P0/P1/P2)', async (t) => {
  const app = createSecurityApp();
  const ts = Date.now();
  const strongPwd = 'StrongPass123!';
  const passwordHash = await hashPassword(strongPwd);

  const superAdminId = uuidv4();
  const managerAId = uuidv4();
  const editorAId = uuidv4();
  const managerBId = uuidv4();
  const groupAId = uuidv4();
  const groupBId = uuidv4();
  const catAId = uuidv4();
  const catBId = uuidv4();

  db.insert(users)
    .values([
      { id: superAdminId, name: 'Sec Admin', email: `sec_admin_${ts}@test.com`, passwordHash, systemRole: 'SUPER_ADMIN', isActive: 1 },
      { id: managerAId, name: 'Sec Mgr A', email: `sec_mgra_${ts}@test.com`, passwordHash, systemRole: 'USER', isActive: 1 },
      { id: editorAId, name: 'Sec Edt A', email: `sec_edta_${ts}@test.com`, passwordHash, systemRole: 'USER', isActive: 1 },
      { id: managerBId, name: 'Sec Mgr B', email: `sec_mgrb_${ts}@test.com`, passwordHash, systemRole: 'USER', isActive: 1 },
    ])
    .run();

  db.insert(financialGroups)
    .values([
      {
        id: groupAId,
        name: `SEC A ${ts}`,
        slug: `sec-a-${ts}`,
        approvalEnabled: 1,
        approvalThreshold: 500000,
        createdBy: managerAId,
      },
      {
        id: groupBId,
        name: `SEC B ${ts}`,
        slug: `sec-b-${ts}`,
        approvalEnabled: 0,
        approvalThreshold: 0,
        createdBy: managerBId,
      },
    ])
    .run();

  db.insert(groupMembers)
    .values([
      { id: uuidv4(), groupId: groupAId, userId: managerAId, groupRole: 'GROUP_MANAGER' },
      { id: uuidv4(), groupId: groupAId, userId: editorAId, groupRole: 'EDITOR' },
      { id: uuidv4(), groupId: groupBId, userId: managerBId, groupRole: 'GROUP_MANAGER' },
    ])
    .run();

  db.insert(groupCategories)
    .values([
      { id: catAId, groupId: groupAId, name: 'Cat A', type: 'EXPENSE', budgetAllocation: 1000000 },
      { id: catBId, groupId: groupBId, name: 'Cat B', type: 'EXPENSE', budgetAllocation: 1000000 },
    ])
    .run();

  const adminToken = generateSessionToken();
  const adminCsrf = generateCsrfToken();
  const mgrAToken = generateSessionToken();
  const mgrACsrf = generateCsrfToken();
  const edtAToken = generateSessionToken();
  const edtACsrf = generateCsrfToken();
  const mgrBToken = generateSessionToken();
  const mgrBCsrf = generateCsrfToken();
  const nowIso = new Date().toISOString();
  const futureExpiry = new Date(Date.now() + 86400_000).toISOString();

  db.insert(sessions)
    .values([
      { id: uuidv4(), userId: superAdminId, tokenHash: hashToken(adminToken), csrfToken: adminCsrf, expiresAt: futureExpiry, lastActiveAt: nowIso },
      { id: uuidv4(), userId: managerAId, tokenHash: hashToken(mgrAToken), csrfToken: mgrACsrf, expiresAt: futureExpiry, lastActiveAt: nowIso },
      { id: uuidv4(), userId: editorAId, tokenHash: hashToken(edtAToken), csrfToken: edtACsrf, expiresAt: futureExpiry, lastActiveAt: nowIso },
      { id: uuidv4(), userId: managerBId, tokenHash: hashToken(mgrBToken), csrfToken: mgrBCsrf, expiresAt: futureExpiry, lastActiveAt: nowIso },
    ])
    .run();

  const createdUploadFiles: string[] = [];

  t.after(() => {
    for (const f of createdUploadFiles) {
      const p = getReceiptAbsolutePath(f);
      if (p && fs.existsSync(p)) {
        try {
          fs.unlinkSync(p);
        } catch {}
      }
    }
    db.delete(financialGroups).where(eq(financialGroups.id, groupAId)).run();
    db.delete(financialGroups).where(eq(financialGroups.id, groupBId)).run();
    db.delete(auditLogs).where(eq(auditLogs.actorId, superAdminId)).run();
    db.delete(auditLogs).where(eq(auditLogs.actorId, managerAId)).run();
    db.delete(auditLogs).where(eq(auditLogs.actorId, editorAId)).run();
    db.delete(auditLogs).where(eq(auditLogs.actorId, managerBId)).run();
    db.delete(users).where(eq(users.id, superAdminId)).run();
    db.delete(users).where(eq(users.id, managerAId)).run();
    db.delete(users).where(eq(users.id, editorAId)).run();
    db.delete(users).where(eq(users.id, managerBId)).run();
  });

  await t.test('1. Real-router CSRF enforcement & strict Origin validation', async () => {
    // Missing X-CSRF-Token on /api/users -> 403
    const r1 = await app.request('/api/users', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: `nextcash_session=${adminToken}`,
      },
      body: JSON.stringify({ name: 'Test', email: `csrf_${ts}@test.com`, password: strongPwd }),
    });
    assert.strictEqual(r1.status, 403);

    // Invalid X-CSRF-Token on /api/groups/:id/transactions -> 403
    const r2 = await app.request(`/api/groups/${groupAId}/transactions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: `nextcash_session=${edtAToken}`,
        'x-csrf-token': 'invalid-token',
      },
      body: JSON.stringify({
        txDate: '2026-12-01',
        type: 'EXPENSE',
        description: 'CSRF Test',
        categoryId: catAId,
        quantity: 1,
        unit: 'Unit',
        unitPrice: 10000,
      }),
    });
    assert.strictEqual(r2.status, 403);

    // Spoofed Origin containing "localhost" substring -> 403
    const r3 = await app.request(`/api/groups/${groupAId}/transactions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: `nextcash_session=${edtAToken}`,
        Host: 'app.nextcash.io',
        Origin: 'https://evil-localhost.com',
        'x-csrf-token': edtACsrf,
      },
      body: JSON.stringify({
        txDate: '2026-12-01',
        type: 'EXPENSE',
        description: 'Origin Bypass Test',
        categoryId: catAId,
        quantity: 1,
        unit: 'Unit',
        unitPrice: 10000,
      }),
    });
    assert.strictEqual(r3.status, 403);

    // Logout without CSRF token -> 403
    const r4 = await app.request('/api/auth/logout', {
      method: 'POST',
      headers: { Cookie: `nextcash_session=${mgrBToken}` },
    });
    assert.strictEqual(r4.status, 403);
  });

  await t.test('2. X-Forwarded-For spoofing does not bypass IP rateLimit when TRUST_PROXY is unset', async () => {
    const prevTrustProxy = process.env.TRUST_PROXY;
    delete process.env.TRUST_PROXY;
    try {
      const rlApp = new Hono();
      rlApp.use(
        '/rl-test',
        rateLimit({
          storeName: `sec-rl-${ts}`,
          max: 2,
          windowMs: 60_000,
          keyGenerator: (c) => getClientIp(c),
        })
      );
      rlApp.post('/rl-test', (c) => c.json({ ok: true }));

      const a = await rlApp.request('/rl-test', {
        method: 'POST',
        headers: { 'x-forwarded-for': '1.1.1.1' },
      });
      assert.strictEqual(a.status, 200);

      const b = await rlApp.request('/rl-test', {
        method: 'POST',
        headers: { 'x-forwarded-for': '2.2.2.2' },
      });
      assert.strictEqual(b.status, 200);

      // 3rd request with spoofed X-Forwarded-For still hits 429
      const c = await rlApp.request('/rl-test', {
        method: 'POST',
        headers: { 'x-forwarded-for': '3.3.3.3' },
      });
      assert.strictEqual(c.status, 429);
    } finally {
      if (prevTrustProxy !== undefined) process.env.TRUST_PROXY = prevTrustProxy;
    }
  });

  await t.test('3. Cross-tenant categoryId IDOR blocked on transactions and import/commit', async () => {
    const rPost = await app.request(`/api/groups/${groupAId}/transactions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: `nextcash_session=${edtAToken}`,
        'x-csrf-token': edtACsrf,
      },
      body: JSON.stringify({
        txDate: '2026-12-01',
        type: 'EXPENSE',
        description: 'Cross-group category',
        categoryId: catBId,
        quantity: 1,
        unit: 'Unit',
        unitPrice: 10000,
      }),
    });
    assert.strictEqual(rPost.status, 400);

    const rCommit = await app.request(`/api/groups/${groupAId}/import/commit`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: `nextcash_session=${edtAToken}`,
        'x-csrf-token': edtACsrf,
      },
      body: JSON.stringify({
        rows: [
          {
            txDate: '2026-12-01',
            description: 'Cross-group import',
            categoryId: catBId,
            quantity: 1,
            unit: 'Unit',
            unitPrice: 10000,
            totalPrice: 10000,
            type: 'EXPENSE',
          },
        ],
      }),
    });
    assert.strictEqual(rCommit.status, 400);
  });

  await t.test('4. Cross-tenant receiptPath hijacking blocked & PDF sandbox headers enforced', async () => {
    const pdfBuf = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF');
    const saved = await saveUploadedReceiptWithMeta(pdfBuf);
    createdUploadFiles.push(saved.filename);

    db.insert(groupDocuments)
      .values({
        id: uuidv4(),
        groupId: groupBId,
        transactionId: null,
        title: 'Group B Confidential PDF',
        originalFilename: 'secret.pdf',
        filePath: saved.filename,
        mimeType: saved.mime,
        fileSize: saved.size,
        uploadedBy: managerBId,
      })
      .run();

    // Editor A cannot attach Group B's file via receiptPath
    const hijackRes = await app.request(`/api/groups/${groupAId}/transactions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: `nextcash_session=${edtAToken}`,
        'x-csrf-token': edtACsrf,
      },
      body: JSON.stringify({
        txDate: '2026-12-01',
        type: 'EXPENSE',
        description: 'Hijack PDF',
        categoryId: catAId,
        quantity: 1,
        unit: 'Unit',
        unitPrice: 10000,
        receiptPath: saved.filename,
      }),
    });
    assert.strictEqual(hijackRes.status, 403);

    // Group B Manager can fetch PDF and receives sandbox CSP + nosniff
    const pdfRes = await app.request(`/uploads/${saved.filename}`, {
      headers: { Cookie: `nextcash_session=${mgrBToken}` },
    });
    assert.strictEqual(pdfRes.status, 200);
    assert.strictEqual(pdfRes.headers.get('x-content-type-options'), 'nosniff');
    assert.ok((pdfRes.headers.get('content-security-policy') || '').includes('sandbox'));
  });

  await t.test('5. Approval workflow bypass blocked on PATCH, DELETE, and import/commit', async () => {
    // Editor creates small tx (100k < 500k -> APPROVED with approvedBy = null)
    const smallRes = await app.request(`/api/groups/${groupAId}/transactions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: `nextcash_session=${edtAToken}`,
        'x-csrf-token': edtACsrf,
      },
      body: JSON.stringify({
        txDate: '2026-12-02',
        type: 'EXPENSE',
        description: 'Small Tx',
        categoryId: catAId,
        quantity: 1,
        unit: 'Unit',
        unitPrice: 100000,
      }),
    });
    assert.strictEqual(smallRes.status, 200);
    const smallTxId = ((await smallRes.json()) as any).transaction.id;

    // Editor escalates nominal to 900k (>= 500k) -> must reset approvalStatus to PENDING
    const escalateRes = await app.request(`/api/groups/${groupAId}/transactions/${smallTxId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Cookie: `nextcash_session=${edtAToken}`,
        'x-csrf-token': edtACsrf,
      },
      body: JSON.stringify({ unitPrice: 900000 }),
    });
    assert.strictEqual(escalateRes.status, 200);
    assert.strictEqual(((await escalateRes.json()) as any).transaction.approvalStatus, 'PENDING');

    // Manager approves it
    const approveRes = await app.request(`/api/groups/${groupAId}/transactions/${smallTxId}/approve`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: `nextcash_session=${mgrAToken}`,
        'x-csrf-token': mgrACsrf,
      },
      body: JSON.stringify({ note: 'Approved' }),
    });
    assert.strictEqual(approveRes.status, 200);

    // Editor CANNOT edit or delete manager-approved transaction -> 403
    const editApprovedRes = await app.request(`/api/groups/${groupAId}/transactions/${smallTxId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Cookie: `nextcash_session=${edtAToken}`,
        'x-csrf-token': edtACsrf,
      },
      body: JSON.stringify({ description: 'Tampered after approval' }),
    });
    assert.strictEqual(editApprovedRes.status, 403);

    const deleteApprovedRes = await app.request(`/api/groups/${groupAId}/transactions/${smallTxId}`, {
      method: 'DELETE',
      headers: {
        Cookie: `nextcash_session=${edtAToken}`,
        'x-csrf-token': edtACsrf,
      },
    });
    assert.strictEqual(deleteApprovedRes.status, 403);

    // Bulk import by Editor with amount >= threshold -> stored as PENDING & HTML stripped
    const importRes = await app.request(`/api/groups/${groupAId}/import/commit`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: `nextcash_session=${edtAToken}`,
        'x-csrf-token': edtACsrf,
      },
      body: JSON.stringify({
        rows: [
          {
            txDate: '2026-12-03',
            description: '<script>alert(1)</script>Server Rack',
            categoryId: catAId,
            quantity: 1,
            unit: 'Unit',
            unitPrice: 750000,
            totalPrice: 750000,
            type: 'EXPENSE',
          },
        ],
      }),
    });
    assert.strictEqual(importRes.status, 200);
    const importedTx = db
      .select()
      .from(transactions)
      .where(and(eq(transactions.groupId, groupAId), eq(transactions.txDate, '2026-12-03')))
      .get();
    assert.ok(importedTx);
    assert.strictEqual(importedTx.description, 'alert(1)Server Rack');
    assert.strictEqual(importedTx.approvalStatus, 'PENDING');
  });

  await t.test('6. Password update does not leak passwordHash to audit_logs', async () => {
    const newPwd = 'UpdatedPass99!';
    const patchRes = await app.request(`/api/users/${editorAId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Cookie: `nextcash_session=${adminToken}`,
        'x-csrf-token': adminCsrf,
      },
      body: JSON.stringify({ password: newPwd }),
    });
    assert.strictEqual(patchRes.status, 200);

    const logs = db
      .select()
      .from(auditLogs)
      .where(and(eq(auditLogs.entityId, editorAId), eq(auditLogs.action, 'UPDATE_USER')))
      .all();
    assert.ok(logs.length > 0);
    const latest = logs[logs.length - 1];
    assert.ok(!latest.newValues?.includes('passwordHash'));
    assert.ok(!latest.newValues?.includes('$argon2id$'));
    assert.ok(latest.newValues?.includes('passwordChanged'));
  });

  await t.test('7. Cannot demote or remove the last GROUP_MANAGER of a group', async () => {
    const demoteRes = await app.request(`/api/groups/${groupAId}/members/${managerAId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Cookie: `nextcash_session=${adminToken}`,
        'x-csrf-token': adminCsrf,
      },
      body: JSON.stringify({ groupRole: 'EDITOR' }),
    });
    assert.strictEqual(demoteRes.status, 400);

    const removeRes = await app.request(`/api/groups/${groupAId}/members/${managerAId}`, {
      method: 'DELETE',
      headers: {
        Cookie: `nextcash_session=${adminToken}`,
        'x-csrf-token': adminCsrf,
      },
    });
    assert.strictEqual(removeRes.status, 400);
  });

  await t.test('8. Weak password rejected & self change-password revokes other sessions', async () => {
    const weakRes = await app.request('/api/users', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: `nextcash_session=${adminToken}`,
        'x-csrf-token': adminCsrf,
      },
      body: JSON.stringify({
        name: 'Weak User',
        email: `weak_${ts}@test.com`,
        password: 'passwordonly',
      }),
    });
    assert.strictEqual(weakRes.status, 400);

    // Create secondary session for Manager B
    const mgrBSecondToken = generateSessionToken();
    const mgrBSecondId = uuidv4();
    db.insert(sessions)
      .values({
        id: mgrBSecondId,
        userId: managerBId,
        tokenHash: hashToken(mgrBSecondToken),
        csrfToken: generateCsrfToken(),
        expiresAt: futureExpiry,
        lastActiveAt: nowIso,
      })
      .run();

    const chgRes = await app.request('/api/auth/change-password', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: `nextcash_session=${mgrBToken}`,
        'x-csrf-token': mgrBCsrf,
      },
      body: JSON.stringify({
        currentPassword: strongPwd,
        newPassword: 'NewStrongPass456!',
      }),
    });
    assert.strictEqual(chgRes.status, 200);

    // Secondary session must have been revoked -> 401
    const revokedRes = await app.request('/api/auth/me', {
      headers: { Cookie: `nextcash_session=${mgrBSecondToken}` },
    });
    assert.strictEqual(revokedRes.status, 401);
  });

  await t.test('9. Idle session older than 24 hours is rejected with 401', async () => {
    const idleToken = generateSessionToken();
    const staleActivity = new Date(Date.now() - 25 * 60 * 60 * 1000).toISOString();
    db.insert(sessions)
      .values({
        id: uuidv4(),
        userId: managerBId,
        tokenHash: hashToken(idleToken),
        csrfToken: generateCsrfToken(),
        expiresAt: futureExpiry,
        lastActiveAt: staleActivity,
      })
      .run();

    const res = await app.request('/api/auth/me', {
      headers: { Cookie: `nextcash_session=${idleToken}` },
    });
    assert.strictEqual(res.status, 401);
  });
});
