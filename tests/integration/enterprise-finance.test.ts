import test from 'node:test';
import assert from 'node:assert/strict';
import { Hono } from 'hono';
import { eq } from 'drizzle-orm';
import { v4 as uuidv4 } from 'uuid';
import { authRouter } from '../../server/src/routes/auth.js';
import { groupsRouter } from '../../server/src/routes/groups.js';
import { transactionsRouter } from '../../server/src/routes/transactions.js';
import { analyticsRouter } from '../../server/src/routes/analytics.js';
import { accountsRouter } from '../../server/src/routes/accounts.js';
import { periodsRouter } from '../../server/src/routes/periods.js';
import { reportsRouter } from '../../server/src/routes/reports.js';
import { db } from '../../server/src/db/index.js';
import { users, financialGroups, groupMembers, groupCategories } from '../../server/src/db/schema.js';
import { hashPassword } from '../../server/src/utils/security.js';
import type { AppEnv } from '../../server/src/types/env.js';

function createApp() {
  const app = new Hono<AppEnv>();
  app.route('/api/auth', authRouter);
  app.route('/api/groups', groupsRouter);
  app.route('/api/groups', transactionsRouter);
  app.route('/api/groups', analyticsRouter);
  app.route('/api/groups', accountsRouter);
  app.route('/api/groups', periodsRouter);
  app.route('/api/groups', reportsRouter);
  return app;
}

async function loginAs(app: Hono<AppEnv>, email: string, password: string) {
  const res = await app.request('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  assert.equal(res.status, 200);
  const data = (await res.json()) as any;
  const setCookie = res.headers.get('set-cookie') || '';
  const cookie = setCookie.split(';')[0];
  return { cookie, csrfToken: data.csrfToken as string };
}

test('Enterprise Finance: Multi-Account, Internal Transfer, Approval, Period Lock & Reports', async (t) => {
  const app = createApp();
  const ts = Date.now();
  const password = 'TestPassword123!';
  const passwordHash = await hashPassword(password);

  const managerId = uuidv4();
  const editorId = uuidv4();
  const groupId = uuidv4();
  const catId = uuidv4();
  const managerEmail = `mgr_ent_${ts}@test.com`;
  const editorEmail = `edt_ent_${ts}@test.com`;

  db.insert(users)
    .values([
      { id: managerId, name: 'Manager Test', email: managerEmail, passwordHash, systemRole: 'USER', isActive: 1 },
      { id: editorId, name: 'Editor Test', email: editorEmail, passwordHash, systemRole: 'USER', isActive: 1 },
    ])
    .run();

  db.insert(financialGroups)
    .values({
      id: groupId,
      name: `ENT TEST ${ts}`,
      slug: `ent-test-${ts}`,
      budgetLimit: 10000000,
      approvalEnabled: 0,
      approvalThreshold: 0,
      createdBy: managerId,
    })
    .run();

  db.insert(groupMembers)
    .values([
      { id: uuidv4(), groupId, userId: managerId, groupRole: 'GROUP_MANAGER' },
      { id: uuidv4(), groupId, userId: editorId, groupRole: 'EDITOR' },
    ])
    .run();

  db.insert(groupCategories)
    .values({ id: catId, groupId, name: 'Operasional', type: 'EXPENSE', budgetAllocation: 5000000 })
    .run();

  t.after(() => {
    db.delete(financialGroups).where(eq(financialGroups.id, groupId)).run();
    db.delete(users).where(eq(users.id, managerId)).run();
    db.delete(users).where(eq(users.id, editorId)).run();
  });

  const mgrAuth = await loginAs(app, managerEmail, password);
  const edtAuth = await loginAs(app, editorEmail, password);

  const mgrHeaders = (json = true) => ({
    Cookie: mgrAuth.cookie,
    'X-CSRF-Token': mgrAuth.csrfToken,
    ...(json ? { 'Content-Type': 'application/json' } : {}),
  });
  const edtHeaders = (json = true) => ({
    Cookie: edtAuth.cookie,
    'X-CSRF-Token': edtAuth.csrfToken,
    ...(json ? { 'Content-Type': 'application/json' } : {}),
  });

  let cashAccId = '';
  let bankAccId = '';
  let pendingTxId = '';
  let rejectedTxId = '';

  await t.test('1. Cash Accounts CRUD & Initial Balances', async () => {
    const res1 = await app.request(`/api/groups/${groupId}/accounts`, {
      method: 'POST',
      headers: mgrHeaders(),
      body: JSON.stringify({ name: 'Kas Operasional Test', accountType: 'CASH', initialBalance: 2000000, isDefault: 1 }),
    });
    assert.equal(res1.status, 200, await res1.clone().text());
    cashAccId = ((await res1.json()) as any).account.id;

    const res2 = await app.request(`/api/groups/${groupId}/accounts`, {
      method: 'POST',
      headers: mgrHeaders(),
      body: JSON.stringify({ name: 'Bank BCA Test', accountType: 'BANK', accountNumber: '12345', initialBalance: 5000000 }),
    });
    assert.equal(res2.status, 200);
    bankAccId = ((await res2.json()) as any).account.id;

    // EDITOR cannot create accounts
    const forbidden = await app.request(`/api/groups/${groupId}/accounts`, {
      method: 'POST',
      headers: edtHeaders(),
      body: JSON.stringify({ name: 'Kas Gelap', accountType: 'CASH', initialBalance: 0 }),
    });
    assert.equal(forbidden.status, 403);
  });

  await t.test('2. Internal Transfer moves balance without inflating Expense/Income', async () => {
    const res = await app.request(`/api/groups/${groupId}/transactions`, {
      method: 'POST',
      headers: mgrHeaders(),
      body: JSON.stringify({
        txDate: '2026-11-10',
        type: 'TRANSFER',
        description: 'Topup Kas dari BCA',
        accountId: bankAccId,
        transferAccountId: cashAccId,
        totalPrice: 1000000,
      }),
    });
    assert.equal(res.status, 200);

    const accRes = await app.request(`/api/groups/${groupId}/accounts`, {
      headers: { Cookie: mgrAuth.cookie },
    });
    const accData = (await accRes.json()) as any;
    const kas = accData.accounts.find((a: any) => a.id === cashAccId);
    const bca = accData.accounts.find((a: any) => a.id === bankAccId);
    assert.equal(kas.currentBalance, 3000000);
    assert.equal(bca.currentBalance, 4000000);

    const anaRes = await app.request(`/api/groups/${groupId}/analytics`, {
      headers: { Cookie: mgrAuth.cookie },
    });
    const anaData = (await anaRes.json()) as any;
    assert.equal(anaData.kpis.totalExpense, 0);
    assert.equal(anaData.kpis.totalIncome, 0);
    assert.equal(anaData.kpis.totalTransfer, 1000000);
    assert.equal(anaData.kpis.totalCashBalance, 7000000);
  });

  await t.test('3. Approval Workflow: threshold gating, approve, reject & RBAC', async () => {
    // Enable approval with threshold 500,000
    const patchRes = await app.request(`/api/groups/${groupId}`, {
      method: 'PATCH',
      headers: mgrHeaders(),
      body: JSON.stringify({ approvalEnabled: 1, approvalThreshold: 500000 }),
    });
    assert.equal(patchRes.status, 200);

    // Editor submits 200,000 (below threshold -> APPROVED)
    const smallRes = await app.request(`/api/groups/${groupId}/transactions`, {
      method: 'POST',
      headers: edtHeaders(),
      body: JSON.stringify({
        txDate: '2026-11-12',
        type: 'EXPENSE',
        description: 'ATK Kecil',
        categoryId: catId,
        accountId: cashAccId,
        quantity: 1,
        unit: 'Paket',
        unitPrice: 200000,
      }),
    });
    assert.equal(smallRes.status, 200);
    assert.equal(((await smallRes.json()) as any).transaction.approvalStatus, 'APPROVED');

    // Editor submits 800,000 (above threshold -> PENDING)
    const bigRes = await app.request(`/api/groups/${groupId}/transactions`, {
      method: 'POST',
      headers: edtHeaders(),
      body: JSON.stringify({
        txDate: '2026-11-15',
        type: 'EXPENSE',
        description: 'Printer Operasional',
        categoryId: catId,
        accountId: bankAccId,
        quantity: 1,
        unit: 'Unit',
        unitPrice: 800000,
      }),
    });
    assert.equal(bigRes.status, 200, await bigRes.clone().text());
    const bigData = (await bigRes.json()) as any;
    pendingTxId = bigData.transaction.id;
    assert.equal(bigData.transaction.approvalStatus, 'PENDING');

    // Editor submits another 600,000 to be rejected
    const rejCreate = await app.request(`/api/groups/${groupId}/transactions`, {
      method: 'POST',
      headers: edtHeaders(),
      body: JSON.stringify({
        txDate: '2026-11-16',
        type: 'EXPENSE',
        description: 'Pengajuan Ditolak',
        categoryId: catId,
        accountId: bankAccId,
        quantity: 1,
        unit: 'Unit',
        unitPrice: 600000,
      }),
    });
    assert.equal(rejCreate.status, 200);
    rejectedTxId = ((await rejCreate.json()) as any).transaction.id;

    // Editor CANNOT approve
    const edtApprove = await app.request(`/api/groups/${groupId}/transactions/${pendingTxId}/approve`, {
      method: 'POST',
      headers: edtHeaders(),
      body: JSON.stringify({}),
    });
    assert.equal(edtApprove.status, 403);

    // Period close BLOCKED while PENDING transactions exist
    const closeBlocked = await app.request(`/api/groups/${groupId}/periods/close`, {
      method: 'POST',
      headers: mgrHeaders(),
      body: JSON.stringify({ period: '2026-11' }),
    });
    assert.equal(closeBlocked.status, 400);

    // Manager approves pendingTxId and rejects rejectedTxId
    const mgrApprove = await app.request(`/api/groups/${groupId}/transactions/${pendingTxId}/approve`, {
      method: 'POST',
      headers: mgrHeaders(),
      body: JSON.stringify({ note: 'Sesuai anggaran' }),
    });
    assert.equal(mgrApprove.status, 200);

    const mgrReject = await app.request(`/api/groups/${groupId}/transactions/${rejectedTxId}/reject`, {
      method: 'POST',
      headers: mgrHeaders(),
      body: JSON.stringify({ note: 'Tidak ada nota' }),
    });
    assert.equal(mgrReject.status, 200);

    // Rejected transaction must be excluded from analytics & account balance
    const anaRes = await app.request(`/api/groups/${groupId}/analytics`, {
      headers: { Cookie: mgrAuth.cookie },
    });
    const anaData = (await anaRes.json()) as any;
    assert.equal(anaData.kpis.totalExpense, 1000000); // 200k + 800k (600k rejected excluded)
  });

  await t.test('4. Period Locking blocks mutations and Reopen restores access', async () => {
    const closeRes = await app.request(`/api/groups/${groupId}/periods/close`, {
      method: 'POST',
      headers: mgrHeaders(),
      body: JSON.stringify({ period: '2026-11', note: 'Tutup buku Nov' }),
    });
    assert.equal(closeRes.status, 200);

    // Creating in locked period -> 403
    const lockedCreate = await app.request(`/api/groups/${groupId}/transactions`, {
      method: 'POST',
      headers: mgrHeaders(),
      body: JSON.stringify({
        txDate: '2026-11-20',
        type: 'EXPENSE',
        description: 'Should be blocked',
        categoryId: catId,
        accountId: cashAccId,
        quantity: 1,
        unit: 'Unit',
        unitPrice: 50000,
      }),
    });
    assert.equal(lockedCreate.status, 403);

    // Deleting in locked period -> 403
    const lockedDelete = await app.request(`/api/groups/${groupId}/transactions/${pendingTxId}`, {
      method: 'DELETE',
      headers: mgrHeaders(false),
    });
    assert.equal(lockedDelete.status, 403);

    // Reopen period
    const reopenRes = await app.request(`/api/groups/${groupId}/periods/2026-11`, {
      method: 'DELETE',
      headers: mgrHeaders(false),
    });
    assert.equal(reopenRes.status, 200);
  });

  await t.test('5. Monthly Financial Report & Account Deletion Guard', async () => {
    const repRes = await app.request(`/api/groups/${groupId}/reports?month=2026-11`, {
      headers: { Cookie: mgrAuth.cookie },
    });
    assert.equal(repRes.status, 200);
    const rep = (await repRes.json()) as any;
    assert.equal(rep.period, '2026-11');
    assert.equal(rep.current.totalExpense, 1000000);
    assert.equal(rep.budgetVsActual.length >= 1, true);
    assert.ok(rep.accountCashflow.length >= 2);
    const kasRow = rep.accountCashflow.find((a: any) => a.id === cashAccId);
    const bcaRow = rep.accountCashflow.find((a: any) => a.id === bankAccId);
    assert.equal(kasRow.closingBalance, 2800000);
    assert.equal(bcaRow.closingBalance, 3200000);

    // Account used in transactions cannot be deleted
    const delGuard = await app.request(`/api/groups/${groupId}/accounts/${bankAccId}`, {
      method: 'DELETE',
      headers: mgrHeaders(false),
    });
    assert.equal(delGuard.status, 400);
  });
});
