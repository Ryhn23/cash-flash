import test from 'node:test';
import assert from 'node:assert/strict';
import { Hono } from 'hono';
import ExcelJS from 'exceljs';
import { eq } from 'drizzle-orm';
import { v4 as uuidv4 } from 'uuid';
import { authRouter } from '../../server/src/routes/auth.js';
import { documentsRouter } from '../../server/src/routes/documents.js';
import { transactionsRouter } from '../../server/src/routes/transactions.js';
import { reportsRouter } from '../../server/src/routes/reports.js';
import { periodsRouter } from '../../server/src/routes/periods.js';
import { receiptsRouter } from '../../server/src/routes/receipts.js';
import { db } from '../../server/src/db/index.js';
import {
  users,
  financialGroups,
  groupMembers,
  groupCategories,
  cashAccounts,
} from '../../server/src/db/schema.js';
import { hashPassword } from '../../server/src/utils/security.js';
import type { AppEnv } from '../../server/src/types/env.js';

const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64'
);

function createApp() {
  const app = new Hono<AppEnv>();
  app.route('/api/auth', authRouter);
  app.route('/api/groups', documentsRouter);
  app.route('/api/groups', transactionsRouter);
  app.route('/api/groups', reportsRouter);
  app.route('/api/groups', periodsRouter);
  app.route('/uploads', receiptsRouter);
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
  return { cookie: setCookie.split(';')[0], csrfToken: data.csrfToken as string };
}

test('Document Vault, Multi-Attachments, Period Lock Guard & Excel Exports', async (t) => {
  const app = createApp();
  const ts = Date.now();
  const password = 'DocPassword123!';
  const passwordHash = await hashPassword(password);

  const mgrId = uuidv4();
  const viewerId = uuidv4();
  const outsiderId = uuidv4();
  const groupId = uuidv4();
  const catId = uuidv4();
  const accId = uuidv4();

  const mgrEmail = `doc_mgr_${ts}@test.com`;
  const viewerEmail = `doc_vw_${ts}@test.com`;
  const outsiderEmail = `doc_out_${ts}@test.com`;

  db.insert(users)
    .values([
      { id: mgrId, name: 'Doc Manager', email: mgrEmail, passwordHash, systemRole: 'USER', isActive: 1 },
      { id: viewerId, name: 'Doc Viewer', email: viewerEmail, passwordHash, systemRole: 'USER', isActive: 1 },
      { id: outsiderId, name: 'Doc Outsider', email: outsiderEmail, passwordHash, systemRole: 'USER', isActive: 1 },
    ])
    .run();

  db.insert(financialGroups)
    .values({
      id: groupId,
      name: `DOC VAULT ${ts}`,
      slug: `doc-vault-${ts}`,
      budgetLimit: 10000000,
      createdBy: mgrId,
    })
    .run();

  db.insert(groupMembers)
    .values([
      { id: uuidv4(), groupId, userId: mgrId, groupRole: 'GROUP_MANAGER' },
      { id: uuidv4(), groupId, userId: viewerId, groupRole: 'VIEWER' },
    ])
    .run();

  db.insert(groupCategories)
    .values({ id: catId, groupId, name: 'Perlengkapan', type: 'EXPENSE', budgetAllocation: 2000000 })
    .run();

  db.insert(cashAccounts)
    .values({ id: accId, groupId, name: 'Kas Dokumen', accountType: 'CASH', initialBalance: 5000000, isDefault: 1 })
    .run();

  t.after(() => {
    db.delete(financialGroups).where(eq(financialGroups.id, groupId)).run();
    db.delete(users).where(eq(users.id, mgrId)).run();
    db.delete(users).where(eq(users.id, viewerId)).run();
    db.delete(users).where(eq(users.id, outsiderId)).run();
  });

  const mgrAuth = await loginAs(app, mgrEmail, password);
  const viewerAuth = await loginAs(app, viewerEmail, password);
  const outsiderAuth = await loginAs(app, outsiderEmail, password);

  let doc1Id = '';
  let doc1FilePath = '';
  let doc2Id = '';
  let txId = '';

  await t.test('1. Upload unlinked document with custom title & enforce tenant file access', async () => {
    const form = new FormData();
    form.append('file', new File([TINY_PNG], 'nota-belanja.png', { type: 'image/png' }));
    form.append('title', 'Nota ATK Tokopedia');
    form.append('note', 'Pembelian kertas');

    const res = await app.request(`/api/groups/${groupId}/documents`, {
      method: 'POST',
      headers: { Cookie: mgrAuth.cookie, 'X-CSRF-Token': mgrAuth.csrfToken },
      body: form,
    });
    assert.equal(res.status, 200);
    const data = (await res.json()) as any;
    doc1Id = data.document.id;
    doc1FilePath = data.document.filePath;
    assert.equal(data.document.title, 'Nota ATK Tokopedia');
    assert.equal(data.document.transactionId, null);

    // Group member can view file
    const memberFileRes = await app.request(`/uploads/${doc1FilePath}`, {
      headers: { Cookie: viewerAuth.cookie },
    });
    assert.equal(memberFileRes.status, 200);

    // Non-member is blocked (403)
    const outsiderFileRes = await app.request(`/uploads/${doc1FilePath}`, {
      headers: { Cookie: outsiderAuth.cookie },
    });
    assert.equal(outsiderFileRes.status, 403);

    // VIEWER cannot upload
    const viewerUpload = await app.request(`/api/groups/${groupId}/documents`, {
      method: 'POST',
      headers: { Cookie: viewerAuth.cookie, 'X-CSRF-Token': viewerAuth.csrfToken },
      body: form,
    });
    assert.equal(viewerUpload.status, 403);
  });

  await t.test('2. Rename, link to transaction & attach second receipt (multi-attachment)', async () => {
    // Create transaction
    const txRes = await app.request(`/api/groups/${groupId}/transactions`, {
      method: 'POST',
      headers: {
        Cookie: mgrAuth.cookie,
        'X-CSRF-Token': mgrAuth.csrfToken,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        txDate: '2026-11-10',
        type: 'EXPENSE',
        description: 'Belanja ATK Kantor',
        categoryId: catId,
        accountId: accId,
        quantity: 2,
        unit: 'Paket',
        unitPrice: 150000,
      }),
    });
    assert.equal(txRes.status, 200);
    txId = ((await txRes.json()) as any).transaction.id;

    // Rename doc1 and link to txId
    const patchRes = await app.request(`/api/groups/${groupId}/documents/${doc1Id}`, {
      method: 'PATCH',
      headers: {
        Cookie: mgrAuth.cookie,
        'X-CSRF-Token': mgrAuth.csrfToken,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ title: 'Invoice ATK Resmi', transactionId: txId }),
    });
    assert.equal(patchRes.status, 200);

    // Upload second receipt directly to the same transaction
    const form2 = new FormData();
    form2.append('file', new File([TINY_PNG], 'transfer.png', { type: 'image/png' }));
    form2.append('title', 'Bukti Transfer BCA');
    const receiptRes = await app.request(`/api/groups/${groupId}/transactions/${txId}/receipt`, {
      method: 'POST',
      headers: { Cookie: mgrAuth.cookie, 'X-CSRF-Token': mgrAuth.csrfToken },
      body: form2,
    });
    assert.equal(receiptRes.status, 200);
    doc2Id = ((await receiptRes.json()) as any).document.id;

    // Verify transaction now reports attachmentCount === 2
    const listRes = await app.request(`/api/groups/${groupId}/transactions`, {
      headers: { Cookie: mgrAuth.cookie },
    });
    const listData = (await listRes.json()) as any;
    const foundTx = listData.transactions.find((t: any) => t.id === txId);
    assert.equal(foundTx.attachmentCount, 2);
  });

  await t.test('3. Export Documents Excel (.xlsx) and Monthly Report Excel (.xlsx)', async () => {
    const docExpRes = await app.request(`/api/groups/${groupId}/documents/export`, {
      headers: { Cookie: viewerAuth.cookie },
    });
    assert.equal(docExpRes.status, 200);
    assert.match(docExpRes.headers.get('content-type') || '', /spreadsheetml\.sheet/);

    const docWb = new ExcelJS.Workbook();
    await docWb.xlsx.load(await docExpRes.arrayBuffer());
    const docSheet = docWb.getWorksheet('Arsip Dokumen');
    assert.ok(docSheet);
    const cellValues: string[] = [];
    docSheet!.eachRow((row) => {
      row.eachCell((c) => {
        if (c.value) cellValues.push(String(c.value));
      });
    });
    assert.ok(cellValues.includes('Invoice ATK Resmi'));
    assert.ok(cellValues.includes('Bukti Transfer BCA'));

    const repExpRes = await app.request(`/api/groups/${groupId}/reports/export?month=2026-11`, {
      headers: { Cookie: viewerAuth.cookie },
    });
    assert.equal(repExpRes.status, 200);
    assert.match(repExpRes.headers.get('content-type') || '', /spreadsheetml\.sheet/);

    const repWb = new ExcelJS.Workbook();
    await repWb.xlsx.load(await repExpRes.arrayBuffer());
    assert.ok(repWb.getWorksheet('Ringkasan'));
    assert.ok(repWb.getWorksheet('Saldo Rekening'));
    assert.ok(repWb.getWorksheet('Realisasi vs Anggaran'));
    assert.ok(repWb.getWorksheet('Transaksi'));
  });

  await t.test('4. Period Lock blocks deleting linked document, and cleanup works when open', async () => {
    const closeRes = await app.request(`/api/groups/${groupId}/periods/close`, {
      method: 'POST',
      headers: {
        Cookie: mgrAuth.cookie,
        'X-CSRF-Token': mgrAuth.csrfToken,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ period: '2026-11' }),
    });
    assert.equal(closeRes.status, 200);

    const lockedDel = await app.request(`/api/groups/${groupId}/documents/${doc1Id}`, {
      method: 'DELETE',
      headers: { Cookie: mgrAuth.cookie, 'X-CSRF-Token': mgrAuth.csrfToken },
    });
    assert.equal(lockedDel.status, 403);

    // Reopen and delete both documents cleanly
    await app.request(`/api/groups/${groupId}/periods/2026-11`, {
      method: 'DELETE',
      headers: { Cookie: mgrAuth.cookie, 'X-CSRF-Token': mgrAuth.csrfToken },
    });

    const del1 = await app.request(`/api/groups/${groupId}/documents/${doc1Id}`, {
      method: 'DELETE',
      headers: { Cookie: mgrAuth.cookie, 'X-CSRF-Token': mgrAuth.csrfToken },
    });
    assert.equal(del1.status, 200);

    const del2 = await app.request(`/api/groups/${groupId}/documents/${doc2Id}`, {
      method: 'DELETE',
      headers: { Cookie: mgrAuth.cookie, 'X-CSRF-Token': mgrAuth.csrfToken },
    });
    assert.equal(del2.status, 200);
  });
});
