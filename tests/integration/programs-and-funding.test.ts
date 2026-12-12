import test from 'node:test';
import assert from 'node:assert/strict';
import { Hono } from 'hono';
import { eq } from 'drizzle-orm';
import { v4 as uuidv4 } from 'uuid';
import ExcelJS from 'exceljs';
import { authRouter } from '../../server/src/routes/auth.js';
import { usersRouter } from '../../server/src/routes/users.js';
import { groupsRouter } from '../../server/src/routes/groups.js';
import { programsRouter } from '../../server/src/routes/programs.js';
import { fundingSourcesRouter } from '../../server/src/routes/funding-sources.js';
import { transactionsRouter } from '../../server/src/routes/transactions.js';
import { analyticsRouter } from '../../server/src/routes/analytics.js';
import { reportsRouter } from '../../server/src/routes/reports.js';
import { excelRouter } from '../../server/src/routes/excel.js';
import { db, initDb } from '../../server/src/db/index.js';
import { users, financialGroups, groupMembers, groupCategories, auditLogs } from '../../server/src/db/schema.js';
import { hashPassword } from '../../server/src/utils/security.js';
import type { AppEnv } from '../../server/src/types/env.js';

initDb();

function createApp() {
  const app = new Hono<AppEnv>();
  app.route('/api/auth', authRouter);
  app.route('/api/users', usersRouter);
  app.route('/api/groups', groupsRouter);
  app.route('/api/groups', programsRouter);
  app.route('/api/groups', fundingSourcesRouter);
  app.route('/api/groups', transactionsRouter);
  app.route('/api/groups', analyticsRouter);
  app.route('/api/groups', reportsRouter);
  app.route('/api/groups', excelRouter);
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

test('Programs, Pagu Anggaran, Funding Sources, IDOR & Admin Create User Fix', async (t) => {
  const app = createApp();
  const ts = Date.now();
  const password = 'TestPassword123!';
  const passwordHash = await hashPassword(password);

  const adminId = uuidv4();
  const managerId = uuidv4();
  const editorId = uuidv4();
  const otherMgrId = uuidv4();
  const groupAId = uuidv4();
  const groupBId = uuidv4();
  const catAId = uuidv4();

  const adminEmail = `pf_admin_${ts}@test.com`;
  const managerEmail = `pf_mgr_${ts}@test.com`;
  const editorEmail = `pf_edt_${ts}@test.com`;
  const otherMgrEmail = `pf_other_${ts}@test.com`;
  const createdUserEmail = `pf_created_${ts}@test.com`;

  db.insert(users)
    .values([
      { id: adminId, name: 'PF Admin', email: adminEmail, passwordHash, systemRole: 'SUPER_ADMIN', isActive: 1 },
      { id: managerId, name: 'PF Manager', email: managerEmail, passwordHash, systemRole: 'USER', isActive: 1 },
      { id: editorId, name: 'PF Editor', email: editorEmail, passwordHash, systemRole: 'USER', isActive: 1 },
      { id: otherMgrId, name: 'PF Other', email: otherMgrEmail, passwordHash, systemRole: 'USER', isActive: 1 },
    ])
    .run();

  db.insert(financialGroups)
    .values([
      { id: groupAId, name: `PF Group A ${ts}`, slug: `pf-a-${ts}`, budgetLimit: 5000000, createdBy: managerId },
      { id: groupBId, name: `PF Group B ${ts}`, slug: `pf-b-${ts}`, budgetLimit: 5000000, createdBy: otherMgrId },
    ])
    .run();

  db.insert(groupMembers)
    .values([
      { id: uuidv4(), groupId: groupAId, userId: managerId, groupRole: 'GROUP_MANAGER' },
      { id: uuidv4(), groupId: groupAId, userId: editorId, groupRole: 'EDITOR' },
      { id: uuidv4(), groupId: groupBId, userId: otherMgrId, groupRole: 'GROUP_MANAGER' },
    ])
    .run();

  db.insert(groupCategories)
    .values({ id: catAId, groupId: groupAId, name: 'Operasional', type: 'EXPENSE', budgetAllocation: 0 })
    .run();

  t.after(() => {
    db.delete(financialGroups).where(eq(financialGroups.id, groupAId)).run();
    db.delete(financialGroups).where(eq(financialGroups.id, groupBId)).run();
    db.delete(auditLogs).where(eq(auditLogs.actorId, adminId)).run();
    db.delete(auditLogs).where(eq(auditLogs.actorId, managerId)).run();
    db.delete(auditLogs).where(eq(auditLogs.actorId, editorId)).run();
    db.delete(auditLogs).where(eq(auditLogs.actorId, otherMgrId)).run();
    db.delete(users).where(eq(users.email, createdUserEmail)).run();
    db.delete(users).where(eq(users.id, adminId)).run();
    db.delete(users).where(eq(users.id, managerId)).run();
    db.delete(users).where(eq(users.id, editorId)).run();
    db.delete(users).where(eq(users.id, otherMgrId)).run();
  });

  const adminAuth = await loginAs(app, adminEmail, password);
  const mgrAuth = await loginAs(app, managerEmail, password);
  const edtAuth = await loginAs(app, editorEmail, password);
  const otherAuth = await loginAs(app, otherMgrEmail, password);

  const headersFor = (auth: { cookie: string; csrfToken: string }, json = true) => ({
    Cookie: auth.cookie,
    'X-CSRF-Token': auth.csrfToken,
    ...(json ? { 'Content-Type': 'application/json' } : {}),
  });

  let progAId = '';
  let progBId = '';
  let fundAId = '';
  let fundBId = '';

  await t.test('1. Admin POST /api/users returns readable string error on 400 and succeeds with strong password', async () => {
    const weakRes = await app.request('/api/users', {
      method: 'POST',
      headers: headersFor(adminAuth),
      body: JSON.stringify({
        name: 'User Lemah',
        email: createdUserEmail,
        password: 'password123', // missing uppercase
        systemRole: 'USER',
      }),
    });
    assert.equal(weakRes.status, 400);
    const weakBody = (await weakRes.json()) as any;
    assert.equal(weakBody.success, false);
    assert.equal(typeof weakBody.error, 'string');
    assert.ok(weakBody.error.length > 5);

    const okRes = await app.request('/api/users', {
      method: 'POST',
      headers: headersFor(adminAuth),
      body: JSON.stringify({
        name: 'User Kuat',
        email: createdUserEmail,
        password: 'StrongUser123',
        systemRole: 'USER',
      }),
    });
    assert.equal(okRes.status, 200);
    const okBody = (await okRes.json()) as any;
    assert.equal(okBody.success, true);
    assert.equal(okBody.user.email, createdUserEmail);
  });

  await t.test('2. Funding Sources CRUD & RBAC', async () => {
    const forbidden = await app.request(`/api/groups/${groupAId}/funding-sources`, {
      method: 'POST',
      headers: headersFor(edtAuth),
      body: JSON.stringify({ name: 'Donatur Gelap', sourceType: 'DONOR' }),
    });
    assert.equal(forbidden.status, 403);

    const createRes = await app.request(`/api/groups/${groupAId}/funding-sources`, {
      method: 'POST',
      headers: headersFor(mgrAuth),
      body: JSON.stringify({ name: 'Yayasan Mitra', sourceType: 'FOUNDATION', description: 'Dana Mitra' }),
    });
    assert.equal(createRes.status, 200);
    fundAId = ((await createRes.json()) as any).fundingSourceId;

    const createB = await app.request(`/api/groups/${groupBId}/funding-sources`, {
      method: 'POST',
      headers: headersFor(otherAuth),
      body: JSON.stringify({ name: 'Sumber Grup B', sourceType: 'DONOR' }),
    });
    assert.equal(createB.status, 200);
    fundBId = ((await createB.json()) as any).fundingSourceId;

    const listRes = await app.request(`/api/groups/${groupAId}/funding-sources`, {
      headers: { Cookie: edtAuth.cookie },
    });
    assert.equal(listRes.status, 200);
    const listBody = (await listRes.json()) as any;
    assert.equal(listBody.fundingSources.length, 1);
    assert.equal(listBody.fundingSources[0].name, 'Yayasan Mitra');
  });

  await t.test('3. Programs & Pagu CRUD, Negative Balance (Piutang), Debt Settlement Expense & Pure External Income', async () => {
    const forbidden = await app.request(`/api/groups/${groupAId}/programs`, {
      method: 'POST',
      headers: headersFor(edtAuth),
      body: JSON.stringify({ name: 'Program Illegal', budgetAllocation: 100000 }),
    });
    assert.equal(forbidden.status, 403);

    const createRes = await app.request(`/api/groups/${groupAId}/programs`, {
      method: 'POST',
      headers: headersFor(mgrAuth),
      body: JSON.stringify({ name: 'Program Pendidikan', budgetAllocation: 1000000 }),
    });
    assert.equal(createRes.status, 200);
    progAId = ((await createRes.json()) as any).programId;

    const createB = await app.request(`/api/groups/${groupBId}/programs`, {
      method: 'POST',
      headers: headersFor(otherAuth),
      body: JSON.stringify({ name: 'Program B', budgetAllocation: 500000 }),
    });
    assert.equal(createB.status, 200);
    progBId = ((await createB.json()) as any).programId;

    // External INCOME (even if programId is sent, server strips programId and keeps Program Pagu untouched!)
    const extIncRes = await app.request(`/api/groups/${groupAId}/transactions`, {
      method: 'POST',
      headers: headersFor(mgrAuth),
      body: JSON.stringify({
        txDate: '2026-12-04',
        type: 'INCOME',
        description: 'Donasi Eksternal Yayasan',
        programId: progAId,
        fundingSourceId: fundAId,
        quantity: 1,
        unit: 'Nominal',
        totalPrice: 2000000,
        entryMode: 'LUMP_SUM',
      }),
    });
    assert.equal(extIncRes.status, 200);
    assert.equal(((await extIncRes.json()) as any).transaction.programId, null);

    // Kas Umum EXPENSE (programId: null) does not touch Program Pagu
    const genExpRes = await app.request(`/api/groups/${groupAId}/transactions`, {
      method: 'POST',
      headers: headersFor(edtAuth),
      body: JSON.stringify({
        txDate: '2026-12-04',
        type: 'EXPENSE',
        expenseKind: 'REGULAR',
        description: 'Biaya Admin Bank Umum',
        categoryId: catAId,
        programId: null,
        quantity: 1,
        unit: 'Nominal',
        totalPrice: 50000,
        entryMode: 'LUMP_SUM',
      }),
    });
    assert.equal(genExpRes.status, 200);

    // Expense exceeding pagu (1,400,000 > 1,000,000 -> remainingBudget = -400,000 piutang)
    const expRes = await app.request(`/api/groups/${groupAId}/transactions`, {
      method: 'POST',
      headers: headersFor(edtAuth),
      body: JSON.stringify({
        txDate: '2026-12-05',
        type: 'EXPENSE',
        expenseKind: 'REGULAR',
        description: 'Pembelian Buku Beasiswa',
        categoryId: catAId,
        programId: progAId,
        fundingSourceId: fundAId,
        quantity: 1,
        unit: 'Nominal',
        totalPrice: 1400000,
        entryMode: 'LUMP_SUM',
      }),
    });
    assert.equal(expRes.status, 200);

    const progAfterExp = await app.request(`/api/groups/${groupAId}/programs`, {
      headers: { Cookie: mgrAuth.cookie },
    });
    const pData1 = ((await progAfterExp.json()) as any).programs.find((p: any) => p.id === progAId);
    assert.equal(pData1.expenseTotal, 1400000);
    assert.equal(pData1.settlementTotal, 0);
    assert.equal(pData1.remainingBudget, -400000);

    // DEBT_SETTLEMENT without programId must be rejected with 400
    const badSettle = await app.request(`/api/groups/${groupAId}/transactions`, {
      method: 'POST',
      headers: headersFor(mgrAuth),
      body: JSON.stringify({
        txDate: '2026-12-06',
        type: 'EXPENSE',
        expenseKind: 'DEBT_SETTLEMENT',
        description: 'Pelunasan Tanpa Program',
        quantity: 1,
        unit: 'Nominal',
        totalPrice: 400000,
        entryMode: 'LUMP_SUM',
      }),
    });
    assert.equal(badSettle.status, 400);

    // DEBT_SETTLEMENT EXPENSE linked to same program pays down the -400,000 deficit from group cash
    const settleRes = await app.request(`/api/groups/${groupAId}/transactions`, {
      method: 'POST',
      headers: headersFor(mgrAuth),
      body: JSON.stringify({
        txDate: '2026-12-06',
        type: 'EXPENSE',
        expenseKind: 'DEBT_SETTLEMENT',
        description: 'Pelunasan Piutang Program Pendidikan',
        programId: progAId,
        fundingSourceId: fundAId,
        quantity: 1,
        unit: 'Nominal',
        totalPrice: 400000,
        entryMode: 'LUMP_SUM',
      }),
    });
    assert.equal(settleRes.status, 200);
    assert.equal(((await settleRes.json()) as any).transaction.expenseKind, 'DEBT_SETTLEMENT');

    const progAfterSettle = await app.request(`/api/groups/${groupAId}/programs`, {
      headers: { Cookie: mgrAuth.cookie },
    });
    const pData2 = ((await progAfterSettle.json()) as any).programs.find((p: any) => p.id === progAId);
    assert.equal(pData2.expenseTotal, 1400000);
    assert.equal(pData2.settlementTotal, 400000);
    assert.equal(pData2.remainingBudget, 0);
  });

  await t.test('4. Cross-tenant IDOR protection on programId and fundingSourceId', async () => {
    const crossProgRes = await app.request(`/api/groups/${groupAId}/transactions`, {
      method: 'POST',
      headers: headersFor(edtAuth),
      body: JSON.stringify({
        txDate: '2026-12-07',
        type: 'EXPENSE',
        description: 'Cross-tenant Program',
        programId: progBId,
        quantity: 1,
        unit: 'Unit',
        unitPrice: 10000,
      }),
    });
    assert.equal(crossProgRes.status, 400);

    const crossFundRes = await app.request(`/api/groups/${groupAId}/transactions`, {
      method: 'POST',
      headers: headersFor(edtAuth),
      body: JSON.stringify({
        txDate: '2026-12-07',
        type: 'EXPENSE',
        description: 'Cross-tenant Funding',
        fundingSourceId: fundBId,
        quantity: 1,
        unit: 'Unit',
        unitPrice: 10000,
      }),
    });
    assert.equal(crossFundRes.status, 400);

    const crossImportRes = await app.request(`/api/groups/${groupAId}/import/commit`, {
      method: 'POST',
      headers: headersFor(edtAuth),
      body: JSON.stringify({
        rows: [
          {
            txDate: '2026-12-07',
            description: 'Cross import',
            programId: progBId,
            quantity: 1,
            unit: 'Unit',
            unitPrice: 10000,
            totalPrice: 10000,
            type: 'EXPENSE',
          },
        ],
      }),
    });
    assert.equal(crossImportRes.status, 400);
  });

  await t.test('5. Analytics, Reports & Excel Export reflect Programs and Funding Sources', async () => {
    const anaRes = await app.request(`/api/groups/${groupAId}/analytics`, {
      headers: { Cookie: mgrAuth.cookie },
    });
    assert.equal(anaRes.status, 200);
    const ana = (await anaRes.json()) as any;
    assert.ok(Array.isArray(ana.programBreakdown));
    assert.ok(Array.isArray(ana.fundingSourceBreakdown));
    const progRow = ana.programBreakdown.find((p: any) => p.id === progAId);
    assert.equal(progRow.remainingBudget, 0);

    const repRes = await app.request(`/api/groups/${groupAId}/reports?month=2026-12`, {
      headers: { Cookie: mgrAuth.cookie },
    });
    assert.equal(repRes.status, 200);
    const rep = (await repRes.json()) as any;
    const repProg = rep.budgetVsActual.find((b: any) => b.id === progAId);
    assert.equal(repProg.actual, 1400000);
    assert.equal(repProg.settlementTotal, 400000);
    assert.equal(repProg.variance, 0);
    assert.equal(rep.fundingSourceSummary.length, 1);
    assert.equal(rep.fundingSourceSummary[0].inflow, 2000000);
    assert.equal(rep.fundingSourceSummary[0].outflow, 1800000);

    const expRes = await app.request(`/api/groups/${groupAId}/export`, {
      headers: { Cookie: mgrAuth.cookie },
    });
    assert.equal(expRes.status, 200);
    const buf = Buffer.from(await expRes.arrayBuffer());
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf as any);
    const progSheet = wb.getWorksheet('Ringkasan Program')!;
    assert.ok(progSheet);
    assert.equal(progSheet.getRow(1).getCell(4).value?.toString().startsWith('Sisa Pagu'), true);
    const belanja = wb.getWorksheet('Belanja')!;
    assert.equal(belanja.getRow(4).getCell(19).value, 'Program');
    assert.equal(belanja.getRow(4).getCell(20).value, 'Sumber Dana');
    assert.equal(belanja.getRow(4).getCell(21).value, 'Alokasi');
    assert.equal(progSheet.getRow(1).getCell(5).value, 'Serapan (%)');
    assert.ok(wb.getWorksheet('Ringkasan Sumber Dana'));

    const repExpRes = await app.request(`/api/groups/${groupAId}/reports/export?month=2026-12`, {
      headers: { Cookie: mgrAuth.cookie },
    });
    assert.equal(repExpRes.status, 200);
    const repBuf = Buffer.from(await repExpRes.arrayBuffer());
    const repWb = new ExcelJS.Workbook();
    await repWb.xlsx.load(repBuf as any);
    assert.ok(repWb.getWorksheet('Sumber Dana'));
    const repTxSheet = repWb.getWorksheet('Transaksi')!;
    assert.equal(repTxSheet.getRow(1).getCell(4).value, 'Alokasi');
  });
});
