import test from 'node:test';
import assert from 'node:assert/strict';
import { Hono } from 'hono';
import { eq } from 'drizzle-orm';
import { v4 as uuidv4 } from 'uuid';
import ExcelJS from 'exceljs';
import { authRouter } from '../../server/src/routes/auth.js';
import { groupsRouter } from '../../server/src/routes/groups.js';
import { accountsRouter } from '../../server/src/routes/accounts.js';
import { programsRouter } from '../../server/src/routes/programs.js';
import { fundingSourcesRouter } from '../../server/src/routes/funding-sources.js';
import { transactionsRouter } from '../../server/src/routes/transactions.js';
import { analyticsRouter } from '../../server/src/routes/analytics.js';
import { reportsRouter } from '../../server/src/routes/reports.js';
import { excelRouter } from '../../server/src/routes/excel.js';
import { periodsRouter } from '../../server/src/routes/periods.js';
import { db, initDb } from '../../server/src/db/index.js';
import {
  users,
  financialGroups,
  groupMembers,
  cashAccounts,
  fundingSources,
  groupPrograms,
  groupCategories,
} from '../../server/src/db/schema.js';
import { hashPassword } from '../../server/src/utils/security.js';
import type { AppEnv } from '../../server/src/types/env.js';

initDb();

function createApp() {
  const app = new Hono<AppEnv>();
  app.route('/api/auth', authRouter);
  app.route('/api/groups', groupsRouter);
  app.route('/api/groups', accountsRouter);
  app.route('/api/groups', programsRouter);
  app.route('/api/groups', fundingSourcesRouter);
  app.route('/api/groups', transactionsRouter);
  app.route('/api/groups', analyticsRouter);
  app.route('/api/groups', reportsRouter);
  app.route('/api/groups', excelRouter);
  app.route('/api/groups', periodsRouter);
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

test('Main Group -> Sub-Group Hierarchy, Auto-Deduction, RBAC Inheritance & Strict Privacy', async (t) => {
  const app = createApp();
  const ts = Date.now();
  const password = 'TestPassword123!';
  const passwordHash = await hashPassword(password);

  const superAdminId = uuidv4();
  const mainManagerId = uuidv4();
  const subAEditorId = uuidv4();

  const superAdminEmail = `h_admin_${ts}@test.com`;
  const mainManagerEmail = `h_mgr_${ts}@test.com`;
  const subAEditorEmail = `h_suba_${ts}@test.com`;

  db.insert(users)
    .values([
      { id: superAdminId, name: 'H Admin', email: superAdminEmail, passwordHash, systemRole: 'SUPER_ADMIN', isActive: 1 },
      { id: mainManagerId, name: 'H Main Mgr', email: mainManagerEmail, passwordHash, systemRole: 'USER', isActive: 1 },
      { id: subAEditorId, name: 'H SubA Editor', email: subAEditorEmail, passwordHash, systemRole: 'USER', isActive: 1 },
    ])
    .run();

  const adminAuth = await loginAs(app, superAdminEmail, password);
  const mgrAuth = await loginAs(app, mainManagerEmail, password);
  const subAAuth = await loginAs(app, subAEditorEmail, password);

  let mainGroupId = '';
  let subAId = '';
  let subBId = '';
  let mainDefaultAccountId = '';
  let mainSecondAccountId = '';
  let mainFundingSourceId = '';

  const authHeaders = (auth: { cookie: string; csrfToken: string }, json = true): Record<string, string> => ({
    Cookie: auth.cookie,
    'X-CSRF-Token': auth.csrfToken,
    ...(json ? { 'Content-Type': 'application/json' } : {}),
  });

  // 1. Create MAIN group and two SUB groups (currency inheritance + no separate account on SUB)
  await t.test('1. Create MAIN group & two SUB groups inheriting currency without separate accounts', async () => {
    const resMain = await app.request('/api/groups', {
      method: 'POST',
      headers: authHeaders(adminAuth),
      body: JSON.stringify({
        name: `KAS UTAMA ${ts}`,
        slug: `kas-utama-${ts}`,
        groupType: 'MAIN',
        currency: 'USD',
        budgetLimit: 0,
      }),
    });
    assert.ok([200, 201].includes(resMain.status));
    const mainData = (await resMain.json()) as any;
    mainGroupId = mainData.groupId;
    const mainDetailRes = await app.request(`/api/groups/${mainGroupId}`, {
      headers: { Cookie: adminAuth.cookie },
    });
    const mainDetail = (await mainDetailRes.json()) as any;
    assert.equal(mainDetail.group.groupType, 'MAIN');
    assert.equal(mainDetail.group.currency, 'USD');

    // Assign mainManager to MAIN group
    const resAssignMain = await app.request(`/api/groups/${mainGroupId}/members`, {
      method: 'POST',
      headers: authHeaders(adminAuth),
      body: JSON.stringify({ userId: mainManagerId, groupRole: 'GROUP_MANAGER' }),
    });
    assert.ok([200, 201].includes(resAssignMain.status));

    // Create second cash account & funding source on MAIN
    const accListRes = await app.request(`/api/groups/${mainGroupId}/accounts`, {
      headers: { Cookie: adminAuth.cookie },
    });
    const accList = (await accListRes.json()) as any;
    assert.equal(accList.accounts.length, 1);
    mainDefaultAccountId = accList.accounts[0].id;

    const acc2Res = await app.request(`/api/groups/${mainGroupId}/accounts`, {
      method: 'POST',
      headers: authHeaders(adminAuth),
      body: JSON.stringify({ name: 'Petty Cash USD', type: 'CASH', currency: 'USD', initialBalance: 0 }),
    });
    assert.ok([200, 201].includes(acc2Res.status));
    mainSecondAccountId = ((await acc2Res.json()) as any).account.id;

    const fsRes = await app.request(`/api/groups/${mainGroupId}/funding-sources`, {
      method: 'POST',
      headers: authHeaders(adminAuth),
      body: JSON.stringify({ name: 'Donatur Pusat', description: 'Dana pusat' }),
    });
    assert.ok([200, 201].includes(fsRes.status));
    mainFundingSourceId = ((await fsRes.json()) as any).fundingSource.id;

    // Main manager creates SUB A & SUB B (pass mismatched currency IDR to verify it inherits USD)
    const resSubA = await app.request('/api/groups', {
      method: 'POST',
      headers: authHeaders(mgrAuth),
      body: JSON.stringify({
        name: `SUB A ${ts}`,
        slug: `sub-a-${ts}`,
        groupType: 'SUB',
        parentId: mainGroupId,
        currency: 'IDR',
      }),
    });
    assert.ok([200, 201].includes(resSubA.status));
    const subAData = (await resSubA.json()) as any;
    subAId = subAData.groupId;
    const subADetailRes = await app.request(`/api/groups/${subAId}`, {
      headers: { Cookie: mgrAuth.cookie },
    });
    const subADetail = (await subADetailRes.json()) as any;
    assert.equal(subADetail.group.groupType, 'SUB');
    assert.equal(subADetail.group.parentId, mainGroupId);
    assert.equal(subADetail.group.currency, 'USD');

    const resSubB = await app.request('/api/groups', {
      method: 'POST',
      headers: authHeaders(mgrAuth),
      body: JSON.stringify({
        name: `SUB B ${ts}`,
        slug: `sub-b-${ts}`,
        groupType: 'SUB',
        parentId: mainGroupId,
      }),
    });
    assert.ok([200, 201].includes(resSubB.status));
    subBId = ((await resSubB.json()) as any).groupId;

    // Verify SUB A has 0 own rows in cash_accounts table
    const subOwnAccounts = db.select().from(cashAccounts).where(eq(cashAccounts.groupId, subAId)).all();
    assert.equal(subOwnAccounts.length, 0);

    // Assign subAEditor strictly to SUB A
    const resAssignSubA = await app.request(`/api/groups/${subAId}/members`, {
      method: 'POST',
      headers: authHeaders(adminAuth),
      body: JSON.stringify({ userId: subAEditorId, groupRole: 'EDITOR' }),
    });
    assert.ok([200, 201].includes(resAssignSubA.status));
  });

  // 2. MAIN allows INCOME & TRANSFER, rejects EXPENSE
  await t.test('2. MAIN group allows INCOME & TRANSFER and rejects EXPENSE (400)', async () => {

    const resInc = await app.request(`/api/groups/${mainGroupId}/transactions`, {
      method: 'POST',
      headers: authHeaders(mgrAuth),
      body: JSON.stringify({
        txDate: '2026-10-01',
        type: 'INCOME',
        description: 'Dana Masuk Utama',
        accountId: mainDefaultAccountId,
        fundingSourceId: mainFundingSourceId,
        quantity: 1,
        unit: 'Paket',
        unitPrice: 1000,
        totalPrice: 1000,
      }),
    });
    assert.ok([200, 201].includes(resInc.status));

    const resTrf = await app.request(`/api/groups/${mainGroupId}/transactions`, {
      method: 'POST',
      headers: authHeaders(mgrAuth),
      body: JSON.stringify({
        txDate: '2026-10-02',
        type: 'TRANSFER',
        description: 'Pindah ke Petty Cash',
        accountId: mainDefaultAccountId,
        transferAccountId: mainSecondAccountId,
        quantity: 1,
        unit: 'Paket',
        unitPrice: 200,
        totalPrice: 200,
      }),
    });
    assert.ok([200, 201].includes(resTrf.status));

    const resExp = await app.request(`/api/groups/${mainGroupId}/transactions`, {
      method: 'POST',
      headers: authHeaders(mgrAuth),
      body: JSON.stringify({
        txDate: '2026-10-03',
        type: 'EXPENSE',
        description: 'Pengeluaran tidak diizinkan di MAIN',
        accountId: mainDefaultAccountId,
        quantity: 1,
        unit: 'Paket',
        unitPrice: 50,
        totalPrice: 50,
      }),
    });
    assert.equal(resExp.status, 400);
  });

  // 3. SUB allows EXPENSE using MAIN account/fundingSource, rejects INCOME/TRANSFER & account/fundingSource mutations
  await t.test('3. SUB groups record EXPENSE using MAIN treasury and block INCOME/TRANSFER/master-data mutations', async () => {

    // SUB A creates a program
    const progRes = await app.request(`/api/groups/${subAId}/programs`, {
      method: 'POST',
      headers: authHeaders(mgrAuth),
      body: JSON.stringify({ name: 'Program A1', budgetLimit: 500 }),
    });
    assert.ok([200, 201].includes(progRes.status));
    const progA1Id = ((await progRes.json()) as any).program.id;

    // SUB A records EXPENSE of 150 on mainDefaultAccountId
    const expARes = await app.request(`/api/groups/${subAId}/transactions`, {
      method: 'POST',
      headers: authHeaders(subAAuth),
      body: JSON.stringify({
        txDate: '2026-10-05',
        type: 'EXPENSE',
        expenseKind: 'REGULAR',
        programId: progA1Id,
        fundingSourceId: mainFundingSourceId,
        accountId: mainDefaultAccountId,
        description: 'Belanja Sub A',
        quantity: 1,
        unit: 'Unit',
        unitPrice: 150,
        totalPrice: 150,
      }),
    });
    assert.ok([200, 201].includes(expARes.status));

    // SUB B records EXPENSE of 50 on mainSecondAccountId
    const expBRes = await app.request(`/api/groups/${subBId}/transactions`, {
      method: 'POST',
      headers: authHeaders(mgrAuth),
      body: JSON.stringify({
        txDate: '2026-10-06',
        type: 'EXPENSE',
        expenseKind: 'REGULAR',
        fundingSourceId: mainFundingSourceId,
        accountId: mainSecondAccountId,
        description: 'Belanja Sub B',
        quantity: 1,
        unit: 'Unit',
        unitPrice: 50,
        totalPrice: 50,
      }),
    });
    assert.ok([200, 201].includes(expBRes.status));

    // SUB A rejects INCOME & TRANSFER
    const subIncRes = await app.request(`/api/groups/${subAId}/transactions`, {
      method: 'POST',
      headers: authHeaders(subAAuth),
      body: JSON.stringify({
        txDate: '2026-10-07',
        type: 'INCOME',
        description: 'Ditolak di Sub',
        accountId: mainDefaultAccountId,
        quantity: 1,
        unit: 'Paket',
        unitPrice: 100,
        totalPrice: 100,
      }),
    });
    assert.equal(subIncRes.status, 400);

    const subTrfRes = await app.request(`/api/groups/${subAId}/transactions`, {
      method: 'POST',
      headers: authHeaders(subAAuth),
      body: JSON.stringify({
        txDate: '2026-10-07',
        type: 'TRANSFER',
        description: 'Transfer Ditolak di Sub',
        accountId: mainDefaultAccountId,
        transferAccountId: mainSecondAccountId,
        quantity: 1,
        unit: 'Paket',
        unitPrice: 50,
        totalPrice: 50,
      }),
    });
    assert.equal(subTrfRes.status, 400);

    // SUB rejects creating accounts or funding sources
    const subAccMut = await app.request(`/api/groups/${subAId}/accounts`, {
      method: 'POST',
      headers: authHeaders(mgrAuth),
      body: JSON.stringify({ name: 'Illegal Sub Account', type: 'CASH' }),
    });
    assert.equal(subAccMut.status, 400);

    const subFsMut = await app.request(`/api/groups/${subAId}/funding-sources`, {
      method: 'POST',
      headers: authHeaders(mgrAuth),
      body: JSON.stringify({ name: 'Illegal Sub FS' }),
    });
    assert.equal(subFsMut.status, 400);
  });

  // 4. Automatic Main balance deduction & consolidated analytics
  await t.test('4. MAIN accounts & analytics automatically deduct SUB A + SUB B expenses and show subGroupBreakdown', async () => {

    const accRes = await app.request(`/api/groups/${mainGroupId}/accounts`, {
      headers: { Cookie: mgrAuth.cookie },
    });
    assert.equal(accRes.status, 200);
    const accData = (await accRes.json()) as any;
    assert.equal(accData.balanceHidden, false);
    // Total: 1000 INCOME - 150 (SUB A) - 50 (SUB B) = 800
    assert.equal(accData.totalBalance, 800);

    const defAcc = accData.accounts.find((a: any) => a.id === mainDefaultAccountId);
    const secAcc = accData.accounts.find((a: any) => a.id === mainSecondAccountId);
    // Default: +1000 - 200 (transfer out) - 150 (Sub A) = 650
    assert.equal(defAcc.currentBalance, 650);
    // Second: +200 (transfer in) - 50 (Sub B) = 150
    assert.equal(secAcc.currentBalance, 150);

    const anRes = await app.request(`/api/groups/${mainGroupId}/analytics`, {
      headers: { Cookie: mgrAuth.cookie },
    });
    assert.equal(anRes.status, 200);
    const anData = (await anRes.json()) as any;
    assert.equal(anData.kpis.hideCashBalance, false);
    assert.equal(anData.kpis.totalIncome, 1000);
    assert.equal(anData.kpis.totalExpense, 200);
    assert.equal(anData.kpis.totalCashBalance, 800);
    assert.ok(Array.isArray(anData.subGroupBreakdown));
    const subABreakdown = anData.subGroupBreakdown.find((s: any) => s.id === subAId);
    const subBBreakdown = anData.subGroupBreakdown.find((s: any) => s.id === subBId);
    assert.equal(subABreakdown.totalExpense, 150);
    assert.equal(subBBreakdown.totalExpense, 50);
  });

  // 5. Strict privacy isolation for SUB A-only user
  await t.test('5. SUB A-only user cannot see MAIN, SUB B, or any Main cash balance across API & Excel', async () => {

    const groupsRes = await app.request('/api/groups', {
      headers: { Cookie: subAAuth.cookie },
    });
    assert.equal(groupsRes.status, 200);
    const groupsData = (await groupsRes.json()) as any;
    assert.equal(groupsData.groups.length, 1);
    assert.equal(groupsData.groups[0].id, subAId);

    // 403 on MAIN and SUB B
    const mainAccForbidden = await app.request(`/api/groups/${mainGroupId}/accounts`, {
      headers: { Cookie: subAAuth.cookie },
    });
    assert.equal(mainAccForbidden.status, 403);

    const subBForbidden = await app.request(`/api/groups/${subBId}/analytics`, {
      headers: { Cookie: subAAuth.cookie },
    });
    assert.equal(subBForbidden.status, 403);

    // Accounts on SUB A hide balance
    const subAccRes = await app.request(`/api/groups/${subAId}/accounts`, {
      headers: { Cookie: subAAuth.cookie },
    });
    assert.equal(subAccRes.status, 200);
    const subAccData = (await subAccRes.json()) as any;
    assert.equal(subAccData.balanceHidden, true);
    assert.equal(subAccData.totalBalance, null);
    for (const acc of subAccData.accounts) {
      assert.equal(acc.currentBalance, 0);
      assert.equal(acc.initialBalance, 0);
      assert.equal(acc.totalIn, 0);
    }

    // Analytics on SUB A hide cash balance
    const subAnRes = await app.request(`/api/groups/${subAId}/analytics`, {
      headers: { Cookie: subAAuth.cookie },
    });
    assert.equal(subAnRes.status, 200);
    const subAnData = (await subAnRes.json()) as any;
    assert.equal(subAnData.kpis.hideCashBalance, true);
    assert.equal(subAnData.kpis.totalCashBalance, 0);
    assert.equal(subAnData.kpis.totalIncome, 0);
    assert.deepEqual(subAnData.accountBalances, []);
    assert.equal(subAnData.kpis.totalExpense, 150);

    // Monthly report on SUB A hides accountCashflow
    const subRepRes = await app.request(`/api/groups/${subAId}/reports?month=2026-10`, {
      headers: { Cookie: subAAuth.cookie },
    });
    assert.equal(subRepRes.status, 200);
    const subRepData = (await subRepRes.json()) as any;
    assert.equal(subRepData.hideCashBalance, true);
    assert.deepEqual(subRepData.accountCashflow, []);

    // Export Excel on SUB A has NO "Saldo Rekening" sheet
    const expRes = await app.request(`/api/groups/${subAId}/export`, {
      headers: { Cookie: subAAuth.cookie },
    });
    assert.equal(expRes.status, 200);
    const buf = Buffer.from(await expRes.arrayBuffer());
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf as any);
    assert.equal(wb.getWorksheet('Saldo Rekening'), undefined);
  });

  // 6. RBAC Inheritance: MAIN manager sees MAIN, SUB A, SUB B
  await t.test('6. MAIN Group Manager automatically inherits access to MAIN, SUB A, and SUB B', async () => {
    const groupsRes = await app.request('/api/groups', {
      headers: { Cookie: mgrAuth.cookie },
    });
    assert.equal(groupsRes.status, 200);
    const ids = ((await groupsRes.json()) as any).groups.map((g: any) => g.id);
    assert.ok(ids.includes(mainGroupId));
    assert.ok(ids.includes(subAId));
    assert.ok(ids.includes(subBId));
  });

  // 7. Period Lock cascade: locking month on MAIN blocks expenses on SUB A
  await t.test('7. Closing a period on MAIN cascades and blocks EXPENSE creation in SUB A', async () => {

    const lockRes = await app.request(`/api/groups/${mainGroupId}/periods/close`, {
      method: 'POST',
      headers: authHeaders(mgrAuth),
      body: JSON.stringify({ period: '2026-10' }),
    });
    assert.equal(lockRes.status, 200);

    const blockedExpRes = await app.request(`/api/groups/${subAId}/transactions`, {
      method: 'POST',
      headers: authHeaders(subAAuth),
      body: JSON.stringify({
        txDate: '2026-10-15',
        type: 'EXPENSE',
        accountId: mainDefaultAccountId,
        description: 'Blocked by Main lock',
        quantity: 1,
        unit: 'Unit',
        unitPrice: 10,
        totalPrice: 10,
      }),
    });
    assert.equal(blockedExpRes.status, 403);
  });

  // 8. Delete protection: cannot delete MAIN while SUB exists
  await t.test('8. Deleting MAIN group with active SUB groups returns 400', async () => {
    const delRes = await app.request(`/api/groups/${mainGroupId}`, {
      method: 'DELETE',
      headers: authHeaders(adminAuth, false),
    });
    assert.equal(delRes.status, 400);
  });

  // 9. Excel import rules: SUB rejects Pemasukan, MAIN rejects Pengeluaran
  await t.test('9. Excel import enforces MAIN=Pemasukan only and SUB=Pengeluaran only', async () => {

    // Build workbook with a Pemasukan row and test on SUB A
    const wbInc = new ExcelJS.Workbook();
    const wsInc = wbInc.addWorksheet('Transaksi');
    wsInc.addRow(['No', 'Tanggal', 'Uraian', 'Jumlah', 'Satuan', 'Harga Satuan', 'Total', 'Kategori', 'Tipe']);
    wsInc.addRow([1, '2026-11-01', 'Invalid Sub Income', 1, 'Paket', 100, 100, 'Umum', 'Pemasukan']);
    const bufInc = await wbInc.xlsx.writeBuffer();
    const formSub = new FormData();
    formSub.append('file', new Blob([bufInc], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), 'sub-inc.xlsx');

    const prevSubRes = await app.request(`/api/groups/${subAId}/import/preview`, {
      method: 'POST',
      headers: { Cookie: subAAuth.cookie, 'X-CSRF-Token': subAAuth.csrfToken },
      body: formSub,
    });
    assert.equal(prevSubRes.status, 200);
    const prevSubData = (await prevSubRes.json()) as any;
    assert.equal(prevSubData.report.validCount, 0);
    assert.equal(prevSubData.report.incompleteCount, 1);

    // Build workbook with a Pengeluaran row and test on MAIN
    const wbExp = new ExcelJS.Workbook();
    const wsExp = wbExp.addWorksheet('Transaksi');
    wsExp.addRow(['No', 'Tanggal', 'Uraian', 'Jumlah', 'Satuan', 'Harga Satuan', 'Total', 'Kategori', 'Tipe']);
    wsExp.addRow([1, '2026-11-01', 'Invalid Main Expense', 1, 'Paket', 100, 100, 'Umum', 'Pengeluaran']);
    const bufExp = await wbExp.xlsx.writeBuffer();
    const formMain = new FormData();
    formMain.append('file', new Blob([bufExp], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), 'main-exp.xlsx');

    const prevMainRes = await app.request(`/api/groups/${mainGroupId}/import/preview`, {
      method: 'POST',
      headers: { Cookie: mgrAuth.cookie, 'X-CSRF-Token': mgrAuth.csrfToken },
      body: formMain,
    });
    assert.equal(prevMainRes.status, 200);
    const prevMainData = (await prevMainRes.json()) as any;
    assert.equal(prevMainData.report.validCount, 0);
    assert.equal(prevMainData.report.incompleteCount, 1);
  });
});
