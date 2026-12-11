import test from 'node:test';
import assert from 'node:assert/strict';
import { Hono } from 'hono';
import { eq } from 'drizzle-orm';
import { v4 as uuidv4 } from 'uuid';
import ExcelJS from 'exceljs';
import { authRouter } from '../../server/src/routes/auth.js';
import { groupsRouter } from '../../server/src/routes/groups.js';
import { transactionsRouter } from '../../server/src/routes/transactions.js';
import { analyticsRouter } from '../../server/src/routes/analytics.js';
import { accountsRouter } from '../../server/src/routes/accounts.js';
import { reportsRouter } from '../../server/src/routes/reports.js';
import { excelRouter } from '../../server/src/routes/excel.js';
import { banksRouter } from '../../server/src/routes/banks.js';
import { db } from '../../server/src/db/index.js';
import { users, financialGroups, groupCategories, banks } from '../../server/src/db/schema.js';
import { hashPassword } from '../../server/src/utils/security.js';
import type { AppEnv } from '../../server/src/types/env.js';

function createApp() {
  const app = new Hono<AppEnv>();
  app.route('/api/auth', authRouter);
  app.route('/api/groups', groupsRouter);
  app.route('/api/groups', transactionsRouter);
  app.route('/api/groups', analyticsRouter);
  app.route('/api/groups', accountsRouter);
  app.route('/api/groups', reportsRouter);
  app.route('/api/groups', excelRouter);
  app.route('/api/banks', banksRouter);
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

test('Multi-Currency & Manual Conversion Integration Suite', async (t) => {
  const app = createApp();
  const ts = Date.now();
  const password = 'TestPassword123!';
  const passwordHash = await hashPassword(password);
  const adminId = uuidv4();
  const adminEmail = `mc_admin_${ts}@test.com`;
  const createdGroupIds: string[] = [];
  const createdBankIds: string[] = [];

  db.insert(users)
    .values({
      id: adminId,
      name: 'MultiCurrency Admin',
      email: adminEmail,
      passwordHash,
      systemRole: 'SUPER_ADMIN',
      isActive: 1,
    })
    .run();

  const auth = await loginAs(app, adminEmail, password);
  const headers = {
    'Content-Type': 'application/json',
    Cookie: auth.cookie,
    'X-CSRF-Token': auth.csrfToken,
  };

  let idrGroupId = '';
  let usdGroupId = '';
  let idrCatId = '';
  let kasIdrId = '';
  let bankUsdId = '';
  let usdExpenseTxId = '';

  t.after(() => {
    for (const gid of createdGroupIds) {
      db.delete(financialGroups).where(eq(financialGroups.id, gid)).run();
    }
    for (const bid of createdBankIds) {
      db.delete(banks).where(eq(banks.id, bid)).run();
    }
    db.delete(users).where(eq(users.id, adminId)).run();
  });

  await t.test('1. Create IDR and USD financial groups with default currency & decimal budget', async () => {
    const resIdr = await app.request('/api/groups', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        name: `Grup IDR ${ts}`,
        slug: `grup-idr-${ts}`,
        description: 'Base IDR',
        currency: 'IDR',
        budgetLimit: 50000000,
      }),
    });
    assert.equal(resIdr.status, 200);
    const dataIdr = (await resIdr.json()) as any;
    idrGroupId = dataIdr.groupId;
    createdGroupIds.push(idrGroupId);

    const resUsd = await app.request('/api/groups', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        name: `Grup USD ${ts}`,
        slug: `grup-usd-${ts}`,
        description: 'Base USD',
        currency: 'USD',
        budgetLimit: 1500.5,
      }),
    });
    assert.equal(resUsd.status, 200);
    const dataUsd = (await resUsd.json()) as any;
    usdGroupId = dataUsd.groupId;
    createdGroupIds.push(usdGroupId);

    const listRes = await app.request('/api/groups', {
      headers: { Cookie: auth.cookie },
    });
    assert.equal(listRes.status, 200);
    const listData = (await listRes.json()) as any;
    const grpIdr = listData.groups.find((g: any) => g.id === idrGroupId);
    const grpUsd = listData.groups.find((g: any) => g.id === usdGroupId);
    assert.equal(grpIdr.currency, 'IDR');
    assert.equal(grpUsd.currency, 'USD');
    assert.equal(grpUsd.budgetLimit, 1500.5);

    // Update currency via PATCH and restore
    const patchRes = await app.request(`/api/groups/${usdGroupId}`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ currency: 'EUR', budgetLimit: 2000.75 }),
    });
    assert.equal(patchRes.status, 200);
    const getUsdRes = await app.request(`/api/groups/${usdGroupId}`, {
      headers: { Cookie: auth.cookie },
    });
    const getUsdData = (await getUsdRes.json()) as any;
    assert.equal(getUsdData.group.currency, 'EUR');
    assert.equal(getUsdData.group.budgetLimit, 2000.75);
  });

  await t.test('2. Setup category & USD-tagged cash account in IDR group', async () => {
    const catId = uuidv4();
    idrCatId = catId;
    db.insert(groupCategories)
      .values({ id: catId, groupId: idrGroupId, name: 'Operasional', type: 'EXPENSE', budgetAllocation: 10000000 })
      .run();

    const accListRes = await app.request(`/api/groups/${idrGroupId}/accounts`, {
      headers: { Cookie: auth.cookie },
    });
    const accListData = (await accListRes.json()) as any;
    kasIdrId = accListData.accounts[0].id;

    const createAccRes = await app.request(`/api/groups/${idrGroupId}/accounts`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        name: 'Rekening Bank USD',
        accountType: 'BANK',
        currency: 'USD',
        initialBalance: 0,
      }),
    });
    assert.equal(createAccRes.status, 200);
    const createAccData = (await createAccRes.json()) as any;
    bankUsdId = createAccData.account.id;
    assert.equal(createAccData.account.currency, 'USD');
  });

  await t.test('3. Record USD Income, IDR Expense, USD Expense, and USD Transfer in IDR group', async () => {
    // Incoming USD $1,000 @ 16,000 -> Rp 16.000.000
    const incRes = await app.request(`/api/groups/${idrGroupId}/transactions`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        txDate: '2026-12-01',
        type: 'INCOME',
        description: 'Dana Hibah USD',
        categoryId: idrCatId,
        accountId: bankUsdId,
        quantity: 1,
        unit: 'Paket',
        originalUnitPrice: 1000,
        originalTotalPrice: 1000,
        currency: 'USD',
        exchangeRate: 16000,
        calcMode: 'FORWARD',
      }),
    });
    assert.equal(incRes.status, 200);
    const incData = (await incRes.json()) as any;
    assert.equal(incData.transaction.currency, 'USD');
    assert.equal(incData.transaction.exchangeRate, 16000);
    assert.equal(incData.transaction.originalTotalPrice, 1000);
    assert.equal(incData.transaction.totalPrice, 16000000);
    assert.ok(
      incData.transaction.conversionNote?.includes('USD') &&
        incData.transaction.conversionNote?.includes('IDR') &&
        incData.transaction.conversionNote?.includes('16.000'),
      `Unexpected conversionNote: ${incData.transaction.conversionNote}`
    );

    // Local IDR Expense Rp 250.000
    const expIdrRes = await app.request(`/api/groups/${idrGroupId}/transactions`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        txDate: '2026-12-02',
        type: 'EXPENSE',
        description: 'ATK Lokal',
        categoryId: idrCatId,
        accountId: kasIdrId,
        quantity: 1,
        unit: 'Paket',
        unitPrice: 250000,
        totalPrice: 250000,
        currency: 'IDR',
        calcMode: 'FORWARD',
      }),
    });
    assert.equal(expIdrRes.status, 200);
    const expIdrData = (await expIdrRes.json()) as any;
    assert.equal(expIdrData.transaction.currency, 'IDR');
    assert.equal(expIdrData.transaction.exchangeRate, 1);
    assert.equal(expIdrData.transaction.originalTotalPrice, null);
    assert.equal(expIdrData.transaction.conversionNote, null);

    // Outgoing USD Expense 2 x $25 @ 16,200 -> Rp 810.000
    const expUsdRes = await app.request(`/api/groups/${idrGroupId}/transactions`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        txDate: '2026-12-03',
        type: 'EXPENSE',
        description: 'Langganan Cloud USD',
        categoryId: idrCatId,
        accountId: bankUsdId,
        quantity: 2,
        unit: 'Unit',
        originalUnitPrice: 25,
        currency: 'USD',
        exchangeRate: 16200,
        calcMode: 'FORWARD',
      }),
    });
    assert.equal(expUsdRes.status, 200);
    const expUsdData = (await expUsdRes.json()) as any;
    usdExpenseTxId = expUsdData.transaction.id;
    assert.equal(expUsdData.transaction.originalTotalPrice, 50);
    assert.equal(expUsdData.transaction.totalPrice, 810000);

    // Transfer USD $100 @ 16,100 from Bank USD -> Kas IDR (Rp 1.610.000)
    const trfRes = await app.request(`/api/groups/${idrGroupId}/transactions`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        txDate: '2026-12-04',
        type: 'TRANSFER',
        description: 'Tukar USD ke Kas IDR',
        accountId: bankUsdId,
        transferAccountId: kasIdrId,
        quantity: 1,
        unit: 'Transfer',
        originalTotalPrice: 100,
        currency: 'USD',
        exchangeRate: 16100,
        calcMode: 'REVERSE',
      }),
    });
    assert.equal(trfRes.status, 200);
    const trfData = (await trfRes.json()) as any;
    assert.equal(trfData.transaction.totalPrice, 1610000);
    assert.equal(trfData.transaction.originalTotalPrice, 100);

    // Verify account balances
    const accAfterRes = await app.request(`/api/groups/${idrGroupId}/accounts`, {
      headers: { Cookie: auth.cookie },
    });
    const accAfterData = (await accAfterRes.json()) as any;
    const bankUsd = accAfterData.accounts.find((a: any) => a.id === bankUsdId);
    const kasIdr = accAfterData.accounts.find((a: any) => a.id === kasIdrId);
    assert.equal(bankUsd.currentBalance, 16000000 - 810000 - 1610000);
    assert.equal(kasIdr.currentBalance, 1610000 - 250000);
  });

  await t.test('4. Reject foreign currency transaction without valid positive exchangeRate', async () => {
    const badRes = await app.request(`/api/groups/${idrGroupId}/transactions`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        txDate: '2026-12-05',
        type: 'EXPENSE',
        description: 'Invalid Rate Tx',
        categoryId: idrCatId,
        accountId: bankUsdId,
        quantity: 1,
        unit: 'Unit',
        originalUnitPrice: 10,
        currency: 'USD',
        calcMode: 'FORWARD',
      }),
    });
    assert.equal(badRes.status, 400);
  });

  await t.test('5. Edit exchangeRate and verify Analytics & Monthly Report reconciliation', async () => {
    // Update USD expense rate 16,200 -> 16,500 => 50 * 16,500 = 825,000
    const patchTxRes = await app.request(`/api/groups/${idrGroupId}/transactions/${usdExpenseTxId}`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({
        currency: 'USD',
        exchangeRate: 16500,
        quantity: 2,
        originalUnitPrice: 25,
        calcMode: 'FORWARD',
      }),
    });
    assert.equal(patchTxRes.status, 200);
    const patchTxData = (await patchTxRes.json()) as any;
    assert.equal(patchTxData.transaction.totalPrice, 825000);
    assert.ok(
      patchTxData.transaction.conversionNote?.includes('16.500'),
      `Expected updated rate 16.500 in conversionNote: ${patchTxData.transaction.conversionNote}`
    );

    const analyticsRes = await app.request(`/api/groups/${idrGroupId}/analytics`, {
      headers: { Cookie: auth.cookie },
    });
    assert.equal(analyticsRes.status, 200);
    const analytics = (await analyticsRes.json()) as any;
    assert.equal(analytics.currency, 'IDR');
    assert.equal(analytics.kpis.totalIncome, 16000000);
    assert.equal(analytics.kpis.totalExpense, 250000 + 825000);
    assert.equal(analytics.kpis.reconciliationStatus, 'OK - Sama');

    const reportRes = await app.request(`/api/groups/${idrGroupId}/reports?month=2026-12`, {
      headers: { Cookie: auth.cookie },
    });
    assert.equal(reportRes.status, 200);
    const report = (await reportRes.json()) as any;
    assert.equal(report.currency, 'IDR');
    assert.equal(report.current.totalExpense, 1075000);
    assert.equal(report.current.totalIncome, 16000000);
    assert.equal(report.current.totalTransfer, 1610000);
  });

  await t.test('6. Excel export & foreign-currency Excel import round-trip', async () => {
    const expRes = await app.request(`/api/groups/${idrGroupId}/export`, {
      headers: { Cookie: auth.cookie },
    });
    assert.equal(expRes.status, 200);
    const buf = Buffer.from(await expRes.arrayBuffer());
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf as any);
    const belanja = wb.getWorksheet('Belanja');
    assert.ok(belanja);
    assert.equal(belanja.getRow(4).getCell(16).value, 'Mata Uang');
    assert.equal(belanja.getRow(4).getCell(17).value, 'Nominal Asal');
    assert.equal(belanja.getRow(4).getCell(18).value, 'Kurs');

    // Build an import workbook with a foreign USD row
    const importWb = new ExcelJS.Workbook();
    const s = importWb.addWorksheet('Transaksi');
    s.getRow(4).values = [
      'No',
      'Tanggal (YYYY-MM-DD)',
      'Tipe',
      'Uraian',
      'Kategori',
      'Rekening',
      'Jumlah',
      'Satuan',
      'Harga Satuan (Rp)',
      'Total Harga (Rp)',
      'Catatan',
      'Mata Uang',
      'Kurs',
    ];
    s.getRow(5).values = [
      1,
      '2026-12-06',
      'Pengeluaran',
      'Pembelian Lisensi USD',
      'Operasional',
      'Rekening Bank USD',
      2,
      'Unit',
      15,
      30,
      'Imported USD',
      'USD',
      16000,
    ];
    const importBuf = Buffer.from(await importWb.xlsx.writeBuffer());
    const form = new FormData();
    form.append('file', new File([importBuf], 'import.xlsx', { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));

    const previewRes = await app.request(`/api/groups/${idrGroupId}/import/preview`, {
      method: 'POST',
      headers: {
        Cookie: auth.cookie,
        'X-CSRF-Token': auth.csrfToken,
      },
      body: form,
    });
    assert.equal(previewRes.status, 200);
    const previewData = (await previewRes.json()) as any;
    assert.equal(previewData.report.validCount, 1);
    const row0 = previewData.report.rows[0];
    assert.equal(row0.currency, 'USD');
    assert.equal(row0.exchangeRate, 16000);
    assert.equal(row0.originalTotalPrice, 30);
    assert.equal(row0.totalPrice, 480000);

    const commitRes = await app.request(`/api/groups/${idrGroupId}/import/commit`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ rows: [row0] }),
    });
    assert.equal(commitRes.status, 200);
  });

  await t.test('7. Create foreign-currency account with openingDate, exchangeRate & recordAsIncome=true', async () => {
    const createAccRes = await app.request(`/api/groups/${idrGroupId}/accounts`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        name: 'Rekening Donasi SGD',
        accountType: 'BANK',
        currency: 'SGD',
        initialBalance: 500,
        exchangeRate: 12000,
        openingDate: '2026-12-07',
        recordAsIncome: true,
      }),
    });
    assert.equal(createAccRes.status, 200);
    const createdAccData = (await createAccRes.json()) as any;
    const sgdAccId = createdAccData.account.id;
    assert.equal(createdAccData.account.initialBalance, 0);

    const accRes = await app.request(`/api/groups/${idrGroupId}/accounts`, {
      headers: { Cookie: auth.cookie },
    });
    const accData = (await accRes.json()) as any;
    const sgdAcc = accData.accounts.find((a: any) => a.id === sgdAccId);
    assert.equal(sgdAcc.totalIn, 6000000);
    assert.equal(sgdAcc.currentBalance, 6000000);

    const txRes = await app.request(`/api/groups/${idrGroupId}/transactions?accountId=${sgdAccId}`, {
      headers: { Cookie: auth.cookie },
    });
    const txData = (await txRes.json()) as any;
    assert.equal(txData.transactions.length, 1);
    const openingTx = txData.transactions[0];
    assert.equal(openingTx.txDate, '2026-12-07');
    assert.equal(openingTx.type, 'INCOME');
    assert.equal(openingTx.unit, 'Nominal');
    assert.equal(openingTx.quantity, 1);
    assert.equal(openingTx.currency, 'SGD');
    assert.equal(openingTx.exchangeRate, 12000);
    assert.equal(openingTx.originalTotalPrice, 500);
    assert.equal(openingTx.totalPrice, 6000000);
    assert.ok(
      openingTx.conversionNote?.includes('SGD') && openingTx.conversionNote?.includes('12.000'),
      `Expected SGD conversionNote on opening INCOME tx: ${openingTx.conversionNote}`
    );

    // Also test non-income foreign opening balance persists openingConversionNote on account
    const createNonIncAccRes = await app.request(`/api/groups/${idrGroupId}/accounts`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        name: 'Rekening Saldo Awal EUR',
        accountType: 'BANK',
        currency: 'EUR',
        initialBalance: 100,
        exchangeRate: 17500,
        openingDate: '2026-12-07',
        recordAsIncome: false,
      }),
    });
    assert.equal(createNonIncAccRes.status, 200);
    const nonIncAccData = (await createNonIncAccRes.json()) as any;
    assert.equal(nonIncAccData.account.initialBalance, 1750000);
    assert.equal(nonIncAccData.account.openingOriginalAmount, 100);
    assert.equal(nonIncAccData.account.openingExchangeRate, 17500);
    assert.equal(nonIncAccData.account.openingDate, '2026-12-07');
    assert.ok(
      nonIncAccData.account.openingConversionNote?.includes('EUR') &&
        nonIncAccData.account.openingConversionNote?.includes('17.500')
    );
  });

  await t.test('8. LUMP_SUM monetary transactions (no qty/unit) in IDR and foreign currency', async () => {
    const lumpIdrRes = await app.request(`/api/groups/${idrGroupId}/transactions`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        txDate: '2026-12-08',
        type: 'INCOME',
        description: 'Donasi Tunai Harian',
        accountId: kasIdrId,
        totalPrice: 1500000,
        currency: 'IDR',
        entryMode: 'LUMP_SUM',
      }),
    });
    assert.equal(lumpIdrRes.status, 200);
    const lumpIdr = (await lumpIdrRes.json()) as any;
    assert.equal(lumpIdr.transaction.quantity, 1);
    assert.equal(lumpIdr.transaction.unit, 'Nominal');
    assert.equal(lumpIdr.transaction.totalPrice, 1500000);
    assert.equal(lumpIdr.transaction.unitPrice, 1500000);

    const lumpUsdRes = await app.request(`/api/groups/${idrGroupId}/transactions`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        txDate: '2026-12-09',
        type: 'EXPENSE',
        description: 'Biaya Admin Bank Internasional',
        categoryId: idrCatId,
        accountId: bankUsdId,
        originalTotalPrice: 12.5,
        currency: 'USD',
        exchangeRate: 16000,
        entryMode: 'LUMP_SUM',
      }),
    });
    assert.equal(lumpUsdRes.status, 200);
    const lumpUsd = (await lumpUsdRes.json()) as any;
    assert.equal(lumpUsd.transaction.quantity, 1);
    assert.equal(lumpUsd.transaction.unit, 'Nominal');
    assert.equal(lumpUsd.transaction.originalTotalPrice, 12.5);
    assert.equal(lumpUsd.transaction.totalPrice, 200000);
  });

  await t.test('9. Reusable Bank Directory (/api/banks) & Account bankName reuse/edit', async () => {
    const bankName = `Bank Test ${ts}`;
    const postBank1 = await app.request('/api/banks', {
      method: 'POST',
      headers,
      body: JSON.stringify({ name: bankName }),
    });
    assert.equal(postBank1.status, 200);
    const bank1Data = (await postBank1.json()) as any;
    createdBankIds.push(bank1Data.bank.id);
    assert.equal(bank1Data.bank.name, bankName);

    // Case-insensitive dedup returns same bank ID
    const postBankDup = await app.request('/api/banks', {
      method: 'POST',
      headers,
      body: JSON.stringify({ name: bankName.toLowerCase() }),
    });
    assert.equal(postBankDup.status, 200);
    const bankDupData = (await postBankDup.json()) as any;
    assert.equal(bankDupData.bank.id, bank1Data.bank.id);

    // Create account with a new bank name -> auto-registered in /api/banks
    const autoBankName = `BSI Syariah ${ts}`;
    const accRes = await app.request(`/api/groups/${idrGroupId}/accounts`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        name: 'Rekening Operasional BSI',
        accountType: 'BANK',
        bankName: autoBankName,
        accountNumber: '700123456',
      }),
    });
    assert.equal(accRes.status, 200);
    const accData = (await accRes.json()) as any;
    assert.equal(accData.account.bankName, autoBankName);

    const listBanksRes = await app.request('/api/banks', {
      headers: { Cookie: auth.cookie },
    });
    const listBanksData = (await listBanksRes.json()) as any;
    const autoBank = listBanksData.banks.find((b: any) => b.name === autoBankName);
    assert.ok(autoBank, 'Account creation should auto-register bankName in reusable directory');
    createdBankIds.push(autoBank.id);

    // Update account to reuse bank1
    const patchAccRes = await app.request(`/api/groups/${idrGroupId}/accounts/${accData.account.id}`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ bankName }),
    });
    assert.equal(patchAccRes.status, 200);
    const patchedAcc = (await patchAccRes.json()) as any;
    assert.equal(patchedAcc.account.bankName, bankName);

    // Reports endpoint includes bankName
    const repRes = await app.request(`/api/groups/${idrGroupId}/reports?month=2026-12`, {
      headers: { Cookie: auth.cookie },
    });
    const repData = (await repRes.json()) as any;
    const repAcc = repData.accountCashflow.find((a: any) => a.id === accData.account.id);
    assert.equal(repAcc.bankName, bankName);

    // Delete bank1 from directory
    const delBankRes = await app.request(`/api/banks/${bank1Data.bank.id}`, {
      method: 'DELETE',
      headers,
    });
    assert.equal(delBankRes.status, 200);
  });
});
