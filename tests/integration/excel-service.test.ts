import test from 'node:test';
import assert from 'node:assert/strict';
import ExcelJS from 'exceljs';
import {
  generateImportTemplateWorkbook,
  generateSafirExcelWorkbook,
  parseAndValidateExcel,
  commitImportedRows,
  type ExportTransactionData,
} from '../../server/src/services/excel.js';
import { db } from '../../server/src/db/index.js';
import { users, financialGroups, groupCategories, groupPrograms, fundingSources, cashAccounts, transactions } from '../../server/src/db/schema.js';
import { eq } from 'drizzle-orm';
import { v4 as uuidv4 } from 'uuid';

test('Tahap 3: Excel Engine Integration (Export, Import Preview & Commit)', async (t) => {
  const sampleTransactions: ExportTransactionData[] = [
    {
      id: 'tx-1',
      txDate: '2026-11-01',
      type: 'EXPENSE',
      description: 'Konsumsi Rapat',
      categoryName: 'Konsumsi',
      quantity: 10,
      unit: 'Kotak',
      unitPrice: 25000,
      totalPrice: 250000,
      dataStatus: 'OK',
      creatorName: 'Ahmad Pencatat',
      verificationNote: null,
    },
    {
      id: 'tx-2',
      txDate: '2026-11-02',
      type: 'EXPENSE',
      description: '=MALICIOUS_FORMULA()',
      categoryName: 'Transportasi',
      quantity: 2,
      unit: 'Tiket',
      unitPrice: 150000,
      totalPrice: 300000,
      dataStatus: 'POTENTIAL_DUPLICATE',
      creatorName: 'Ahmad Pencatat',
      verificationNote: null,
    },
  ];

  const sampleCategories = [
    { name: 'Konsumsi', budgetAllocation: 2000000 },
    { name: 'Transportasi', budgetAllocation: 5000000 },
  ];

  let generatedBuffer: ExcelJS.Buffer;

  await t.test('generateSafirExcelWorkbook produces valid multi-sheet workbook with live formulas and accounts sheet', async () => {
    generatedBuffer = await generateSafirExcelWorkbook('Grup Test Safir', sampleTransactions, sampleCategories, {
      organizationName: 'Yayasan Test',
      fundingSources: [
        { name: 'Donatur A', sourceType: 'DONOR', inflow: 1000000, outflow: 550000, net: 450000 },
      ],
      accounts: [
        {
          name: 'Kas Utama',
          accountType: 'CASH',
          accountNumber: null,
          initialBalance: 1000000,
          totalIn: 0,
          totalOut: 550000,
          currentBalance: 450000,
        },
      ],
    });
    assert.ok(generatedBuffer, 'Workbook buffer should be generated');

    // Reload workbook with ExcelJS to inspect contents
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(generatedBuffer as any);

    const belanjaSheet = wb.getWorksheet('Belanja');
    assert.ok(belanjaSheet, 'Sheet "Belanja" must exist');

    const ringkasanSheet = wb.getWorksheet('Ringkasan');
    assert.ok(ringkasanSheet, 'Sheet "Ringkasan" must exist');

    const accountsSheet = wb.getWorksheet('Saldo Rekening');
    assert.ok(accountsSheet, 'Sheet "Saldo Rekening" must exist');

    const fundingSheet = wb.getWorksheet('Ringkasan Sumber Dana');
    assert.ok(fundingSheet, 'Sheet "Ringkasan Sumber Dana" must exist');

    // Verify Belanja col 21 is Alokasi & Ringkasan has 5 cols (no obsolete Anggaran column)
    assert.strictEqual(belanjaSheet.getRow(4).getCell(21).value, 'Alokasi');
    assert.strictEqual(ringkasanSheet.getRow(3).getCell(5).value, '% dari Total');
    assert.strictEqual(ringkasanSheet.getRow(3).getCell(6).value, null);

    // Verify Belanja header & formulas
    const row5 = belanjaSheet.getRow(5);
    // Column 7 has formula for Total: ROUND(D5*F5,0)
    const totalCell = row5.getCell(7);
    assert.ok(typeof totalCell.value === 'object' && 'formula' in totalCell.value, 'Total price cell must have live formula');
    assert.strictEqual((totalCell.value as any).formula, 'ROUND(D5*F5,0)');

    // Verify formula injection sanitization on description in row 6
    const row6 = belanjaSheet.getRow(6);
    const descCell = row6.getCell(3);
    assert.ok(String(descCell.value).startsWith("'="), 'Malicious formula must be escaped with leading apostrophe');

    // Verify Ringkasan sheet formulas
    // Categories row (starts row 4)
    const rRow4 = ringkasanSheet.getRow(4);
    const countFormulaCell = rRow4.getCell(3);
    assert.ok(typeof countFormulaCell.value === 'object' && 'formula' in countFormulaCell.value);
    assert.ok((countFormulaCell.value as any).formula.includes('COUNTIFS'));

    const sumFormulaCell = rRow4.getCell(4);
    assert.ok(typeof sumFormulaCell.value === 'object' && 'formula' in sumFormulaCell.value);
    assert.ok((sumFormulaCell.value as any).formula.includes('SUMIFS'));
  });

  await t.test('parseAndValidateExcel parses Excel buffer and detects duplicates & incomplete rows', async () => {
    // Setup test group in SQLite
    const testGroupId = uuidv4();
    const testUserId = uuidv4();
    const testCatId = uuidv4();

    db.insert(users).values({
      id: testUserId,
      name: 'User Excel Test',
      email: `excel_test_${Date.now()}@example.com`,
      passwordHash: 'dummy',
      systemRole: 'USER',
    }).run();

    db.insert(financialGroups).values({
      id: testGroupId,
      name: 'Group Excel Test',
      slug: `group-excel-${Date.now()}`,
      createdBy: testUserId,
    }).run();

    db.insert(groupCategories).values({
      id: testCatId,
      groupId: testGroupId,
      name: 'Konsumsi',
      type: 'EXPENSE',
    }).run();

    // Create an in-memory workbook to test parser
    const testWb = new ExcelJS.Workbook();
    const ws = testWb.addWorksheet('Belanja');
    ws.addRow(['No', 'Tanggal', 'Uraian', 'Jumlah', 'Satuan', 'Harga Satuan', 'Total', 'Kategori', 'Tipe']);
    // Row 2: Valid
    ws.addRow([1, '2026-11-10', 'Beli Air Mineral', 5, 'Dus', 30000, 150000, 'Konsumsi', 'Pengeluaran']);
    // Row 3: Incomplete (zero total & zero price)
    ws.addRow([2, '2026-11-10', 'Beli Kopi Tanpa Harga', 1, 'Pcs', 0, 0, 'Konsumsi', 'Pengeluaran']);
    // Row 4: Duplicate of Row 2
    ws.addRow([3, '2026-11-10', 'beli air mineral', 5, 'Dus', 30000, 150000, 'Konsumsi', 'Pengeluaran']);

    const buffer = Buffer.from(await testWb.xlsx.writeBuffer());

    const preview = await parseAndValidateExcel(buffer, testGroupId, [{ id: testCatId, name: 'Konsumsi' }]);

    assert.strictEqual(preview.totalRows, 3);
    assert.strictEqual(preview.validCount, 1);
    assert.strictEqual(preview.incompleteCount, 1);
    assert.strictEqual(preview.duplicateCount, 1);

    // Commit only the valid row
    const validRows = preview.rows.filter((r) => r.status === 'OK');
    const committedCount = await commitImportedRows(testGroupId, testUserId, validRows);
    assert.strictEqual(committedCount, 1);

    const dbTxs = db.select().from(transactions).where(eq(transactions.groupId, testGroupId)).all();
    assert.strictEqual(dbTxs.length, 1);
    assert.strictEqual(dbTxs[0].description, 'Beli Air Mineral');
    assert.strictEqual(dbTxs[0].totalPrice, 150000);

    // Clean up
    db.delete(financialGroups).where(eq(financialGroups.id, testGroupId)).run();
    db.delete(users).where(eq(users.id, testUserId)).run();
  });

  await t.test('generateImportTemplateWorkbook round-trips with parseAndValidateExcel and auto-creates new categories', async () => {
    const testGroupId = uuidv4();
    const testUserId = uuidv4();
    const testCatId = uuidv4();
    const testAccId = uuidv4();

    db.insert(users)
      .values({
        id: testUserId,
        name: 'Template User',
        email: `tpl_test_${Date.now()}@example.com`,
        passwordHash: 'dummy',
        systemRole: 'USER',
      })
      .run();

    db.insert(financialGroups)
      .values({
        id: testGroupId,
        name: 'Group Template Test',
        slug: `group-tpl-${Date.now()}`,
        createdBy: testUserId,
      })
      .run();

    db.insert(groupCategories)
      .values({ id: testCatId, groupId: testGroupId, name: 'Logistik', type: 'EXPENSE' })
      .run();

    db.insert(cashAccounts)
      .values({
        id: testAccId,
        groupId: testGroupId,
        name: 'Bank Mandiri',
        accountType: 'BANK',
        initialBalance: 0,
        isDefault: 1,
      })
      .run();

    const tplBuf = await generateImportTemplateWorkbook({
      groupName: 'Group Template Test',
      organizationName: 'Yayasan Cinta Kasih',
      categories: [{ name: 'Logistik' }],
      accounts: [{ name: 'Bank Mandiri', accountType: 'BANK', isDefault: 1 }],
      units: ['Box', 'Unit'],
    });

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(tplBuf as any);
    assert.ok(wb.getWorksheet('Transaksi'), 'Sheet "Transaksi" must exist');
    assert.ok(wb.getWorksheet('Referensi'), 'Sheet "Referensi" must exist');

    // Add a row with a brand-new dynamic category name
    const txSheet = wb.getWorksheet('Transaksi')!;
    txSheet.getRow(7).values = [
      3,
      '2026-12-10',
      'Pengeluaran',
      'Beli Peralatan Baru',
      'Peralatan Khusus',
      'Bank Mandiri',
      2,
      'Box',
      125000,
      250000,
      'Auto-cat test',
    ];
    const editedBuf = Buffer.from(await wb.xlsx.writeBuffer());

    const preview = await parseAndValidateExcel(
      editedBuf,
      testGroupId,
      [{ id: testCatId, name: 'Logistik' }],
      [{ id: testAccId, name: 'Bank Mandiri', isDefault: 1 }]
    );

    assert.ok(preview.newCategoryNames.includes('Peralatan Khusus'));
    const customRow = preview.rows.find((r) => r.description === 'Beli Peralatan Baru');
    assert.ok(customRow);
    assert.strictEqual(customRow.isNewCategory, true);
    assert.strictEqual(customRow.accountId, testAccId);

    const committed = await commitImportedRows(testGroupId, testUserId, [customRow], {
      autoCreateCategories: true,
    });
    assert.strictEqual(committed, 1);

    const catsAfter = db
      .select()
      .from(groupCategories)
      .where(eq(groupCategories.groupId, testGroupId))
      .all();
    assert.ok(catsAfter.some((c) => c.name === 'Peralatan Khusus'));

    db.delete(financialGroups).where(eq(financialGroups.id, testGroupId)).run();
    db.delete(users).where(eq(users.id, testUserId)).run();
  });

  await t.test('Template, preview & commit handle Pelunasan Piutang, Nominal LUMP_SUM, and pure INCOME rules', async () => {
    const testGroupId = uuidv4();
    const testUserId = uuidv4();
    const testCatId = uuidv4();
    const testProgId = uuidv4();
    const testFundId = uuidv4();
    const testAccId = uuidv4();

    db.insert(users)
      .values({
        id: testUserId,
        name: 'Schema Sync User',
        email: `schema_sync_${Date.now()}@example.com`,
        passwordHash: 'dummy',
        systemRole: 'USER',
      })
      .run();

    db.insert(financialGroups)
      .values({
        id: testGroupId,
        name: 'Schema Sync Group',
        slug: `schema-sync-${Date.now()}`,
        createdBy: testUserId,
      })
      .run();

    db.insert(groupCategories)
      .values({ id: testCatId, groupId: testGroupId, name: 'Operasional', type: 'EXPENSE' })
      .run();

    db.insert(groupPrograms)
      .values({ id: testProgId, groupId: testGroupId, name: 'Program Pendidikan', budgetAllocation: 5000000 })
      .run();

    db.insert(fundingSources)
      .values({ id: testFundId, groupId: testGroupId, name: 'Donatur Tetap', sourceType: 'DONOR' })
      .run();

    db.insert(cashAccounts)
      .values({
        id: testAccId,
        groupId: testGroupId,
        name: 'Kas Utama',
        accountType: 'CASH',
        initialBalance: 0,
        isDefault: 1,
      })
      .run();

    const tplBuf = await generateImportTemplateWorkbook({
      groupName: 'Schema Sync Group',
      categories: [{ name: 'Operasional' }],
      programs: [{ name: 'Program Pendidikan', budgetAllocation: 5000000 }],
      fundingSources: [{ name: 'Donatur Tetap', sourceType: 'DONOR' }],
      accounts: [{ name: 'Kas Utama', accountType: 'CASH', isDefault: 1 }],
      units: ['Unit', 'Paket'],
    });

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(tplBuf as any);
    const txSheet = wb.getWorksheet('Transaksi')!;
    const refSheet = wb.getWorksheet('Referensi')!;

    assert.strictEqual(
      txSheet.getCell('C5').dataValidation?.formulae?.[0],
      '"Pengeluaran,Pelunasan Piutang,Pemasukan"'
    );
    const refUnits = [2, 3, 4].map((r) => refSheet.getRow(r).getCell(3).value);
    assert.ok(refUnits.includes('Nominal'));

    // Row 7: Valid EXPENSE with Program & Funding Source
    txSheet.getRow(7).values = [
      3,
      '2026-12-11',
      'Pengeluaran',
      'Beli Buku Paket',
      'Operasional',
      'Kas Utama',
      10,
      'Paket',
      50000,
      500000,
      '',
      'IDR',
      1,
      'Program Pendidikan',
      'Donatur Tetap',
    ];
    // Row 8: Valid Pelunasan Piutang (DEBT_SETTLEMENT) with Program
    txSheet.getRow(8).values = [
      4,
      '2026-12-11',
      'Pelunasan Piutang',
      'Lunasi Defisit Pendidikan',
      'Operasional',
      'Kas Utama',
      1,
      'Nominal',
      100000,
      100000,
      '',
      'IDR',
      1,
      'Program Pendidikan',
      'Donatur Tetap',
    ];
    // Row 9: Valid Pemasukan (Nominal LUMP_SUM, Program stripped even if filled)
    txSheet.getRow(9).values = [
      5,
      '2026-12-11',
      'Pemasukan',
      'Donasi Eksternal',
      'Operasional',
      'Kas Utama',
      3,
      'Nominal',
      0,
      2000000,
      '',
      'IDR',
      1,
      'Program Pendidikan',
      'Donatur Tetap',
    ];
    // Row 10: Invalid Pelunasan Piutang without Program
    txSheet.getRow(10).values = [
      6,
      '2026-12-11',
      'Pelunasan Piutang',
      'Pelunasan Tanpa Program',
      'Operasional',
      'Kas Utama',
      1,
      'Nominal',
      50000,
      50000,
      '',
      'IDR',
      1,
      '',
      '',
    ];

    const editedBuf = Buffer.from(await wb.xlsx.writeBuffer());
    const preview = await parseAndValidateExcel(
      editedBuf,
      testGroupId,
      [{ id: testCatId, name: 'Operasional' }],
      [{ id: testAccId, name: 'Kas Utama', isDefault: 1 }]
    );

    const rowExp = preview.rows.find((r) => r.description === 'Beli Buku Paket')!;
    const rowSettle = preview.rows.find((r) => r.description === 'Lunasi Defisit Pendidikan')!;
    const rowInc = preview.rows.find((r) => r.description === 'Donasi Eksternal')!;
    const rowInvalid = preview.rows.find((r) => r.description === 'Pelunasan Tanpa Program')!;

    assert.strictEqual(rowExp.status, 'OK');
    assert.strictEqual(rowExp.expenseKind, 'REGULAR');
    assert.strictEqual(rowExp.programId, testProgId);
    assert.strictEqual(rowExp.fundingSourceId, testFundId);

    assert.strictEqual(rowSettle.status, 'OK');
    assert.strictEqual(rowSettle.type, 'EXPENSE');
    assert.strictEqual(rowSettle.expenseKind, 'DEBT_SETTLEMENT');
    assert.strictEqual(rowSettle.programId, testProgId);
    assert.strictEqual(rowSettle.unit, 'Nominal');

    assert.strictEqual(rowInc.status, 'OK');
    assert.strictEqual(rowInc.type, 'INCOME');
    assert.strictEqual(rowInc.programId, null);
    assert.strictEqual(rowInc.quantity, 1);
    assert.strictEqual(rowInc.unit, 'Nominal');

    assert.strictEqual(rowInvalid.status, 'INCOMPLETE');
    assert.ok(rowInvalid.errors.some((e) => e.includes('Program wajib diisi')));

    const committed = await commitImportedRows(testGroupId, testUserId, [rowExp, rowSettle, rowInc]);
    assert.strictEqual(committed, 3);

    const dbTxs = db.select().from(transactions).where(eq(transactions.groupId, testGroupId)).all();
    const dbSettle = dbTxs.find((x) => x.description === 'Lunasi Defisit Pendidikan')!;
    const dbInc = dbTxs.find((x) => x.description === 'Donasi Eksternal')!;
    assert.strictEqual(dbSettle.expenseKind, 'DEBT_SETTLEMENT');
    assert.strictEqual(dbSettle.programId, testProgId);
    assert.strictEqual(dbInc.type, 'INCOME');
    assert.strictEqual(dbInc.programId, null);
    assert.strictEqual(dbInc.fundingSourceId, testFundId);

    db.delete(financialGroups).where(eq(financialGroups.id, testGroupId)).run();
    db.delete(users).where(eq(users.id, testUserId)).run();
  });
});

