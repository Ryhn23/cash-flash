import ExcelJS from 'exceljs';
import { sanitizeFormula, unescapeFormula, normalizeDescription } from '../utils/security.js';
import {
  SUPPORTED_CURRENCIES,
  getCurrencyMeta,
  normalizeCurrency,
  roundForCurrency,
  isSupportedCurrency,
  buildConversionNote,
} from '../utils/currency.js';
import { db } from '../db/index.js';
import { transactions, groupCategories, groupPrograms, fundingSources, cashAccounts, users } from '../db/schema.js';
import { eq, and, inArray } from 'drizzle-orm';
import { recalculateGroupAnomalies } from './anomaly.js';
import { getDefaultAccountId } from './accounts.js';
import { getTreasuryGroupId } from './hierarchy.js';
import { v4 as uuidv4 } from 'uuid';

export interface ExportTransactionData {
  id: string;
  txDate: string;
  type: string;
  expenseKind?: string | null;
  description: string;
  categoryName: string;
  programName?: string | null;
  fundingSourceName?: string | null;
  accountName?: string | null;
  quantity: number;
  unit: string;
  unitPrice: number;
  totalPrice: number;
  currency?: string | null;
  exchangeRate?: number | null;
  originalTotalPrice?: number | null;
  conversionNote?: string | null;
  approvalStatus?: string | null;
  dataStatus: string;
  attachments?: string | null;
  creatorName: string;
  verificationNote?: string | null;
}

export interface ImportTemplateParams {
  groupName: string;
  groupType?: 'MAIN' | 'SUB';
  hasParent?: boolean;
  currency?: string;
  organizationName?: string;
  categories: Array<{ name: string; budgetAllocation?: number }>;
  programs?: Array<{ name: string; budgetAllocation?: number }>;
  fundingSources?: Array<{ name: string; sourceType?: string }>;
  accounts: Array<{ name: string; accountType: string; isDefault: number }>;
  units: string[];
}

/**
 * Generate dynamic .xlsx import template tailored to a financial group's
 * current categories, cash accounts, and units.
 */
export async function generateImportTemplateWorkbook(
  params: ImportTemplateParams
): Promise<ExcelJS.Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'NextCash';
  workbook.lastModifiedBy = 'NextCash';
  workbook.created = new Date();
  workbook.modified = new Date();

  const catNames = params.categories.map((c) => c.name);
  const progNames = (params.programs || []).map((p) => p.name);
  const fundNames = (params.fundingSources || []).map((f) => f.name);
  const accNames = params.accounts.length > 0 ? params.accounts.map((a) => a.name) : ['Kas Utama'];
  const baseUnits = params.units.length > 0 ? params.units : ['Unit', 'Paket', 'Pcs'];
  const unitNames = Array.from(new Set([...baseUnits, 'Nominal']));
  const currMeta = getCurrencyMeta(params.currency);

  // Sheet 1: Transaksi (Main input sheet)
  const sheet = workbook.addWorksheet('Transaksi', {
    views: [{ state: 'frozen', ySplit: 4 }],
  });

  sheet.mergeCells('A1:O1');
  const titleCell = sheet.getCell('A1');
  titleCell.value = `TEMPLATE IMPOR TRANSAKSI - ${params.groupName.toUpperCase()} (${currMeta.code})`;
  titleCell.font = { name: 'Arial', size: 13, bold: true, color: { argb: 'FF111827' } };
  sheet.getRow(1).height = 26;

  sheet.mergeCells('A2:O2');
  const subCell = sheet.getCell('A2');
  const brandLabel = params.organizationName
    ? `NextCash untuk ${params.organizationName}`
    : 'NextCash';
  subCell.value = `${brandLabel} | Mata Uang Grup: ${currMeta.code} (${currMeta.symbol}) | Isi mulai baris 5 (baris 5-6 contoh). Tipe: Pengeluaran, Pelunasan Piutang, atau Pemasukan; gunakan Satuan "Nominal" untuk nominal uang langsung.`;
  subCell.font = { name: 'Arial', size: 9, italic: true, color: { argb: 'FF4B5563' } };
  sheet.getRow(2).height = 18;

  const headers = [
    'No',
    'Tanggal (YYYY-MM-DD)',
    'Tipe',
    'Uraian',
    'Kategori',
    'Rekening',
    'Jumlah',
    'Satuan',
    `Harga Satuan (${currMeta.symbol})`,
    `Total Harga (${currMeta.symbol})`,
    'Catatan',
    'Mata Uang',
    'Kurs',
    'Program',
    'Sumber Dana',
  ];
  const headerRow = sheet.getRow(4);
  headerRow.values = headers;
  styleTableHeaderRow(headerRow);

  const defaultCat = catNames[0] || 'Operasional';
  const defaultProg = progNames[0] || '';
  const defaultFund = fundNames[0] || '';
  const defaultAcc = params.accounts.find((a) => a.isDefault === 1)?.name || accNames[0];
  const defaultUnit = unitNames[0];
  const todayStr = new Date().toISOString().split('T')[0];

  const sampleUnit1 = currMeta.decimals === 0 ? 50000 : 50;
  const sampleTotal1 = currMeta.decimals === 0 ? 100000 : 100;
  const sampleUnit2 = currMeta.decimals === 0 ? 1000000 : 1000;

  const isMain = params.groupType === 'MAIN';
  const isStrictSub = params.groupType === 'SUB' && Boolean(params.hasParent);
  const tipeValidation = isMain
    ? '"Pemasukan"'
    : isStrictSub
      ? '"Pengeluaran,Pelunasan Piutang"'
      : '"Pengeluaran,Pelunasan Piutang,Pemasukan"';

  const sampleRows = isMain
    ? [
        [
          1,
          todayStr,
          'Pemasukan',
          'Contoh: Penerimaan Dana Eksternal',
          defaultCat,
          defaultAcc,
          1,
          'Nominal',
          sampleUnit2,
          { formula: `ROUND(G5*I5,${currMeta.decimals})`, result: sampleUnit2 },
          'Contoh pemasukan dana eksternal (boleh dihapus)',
          currMeta.code,
          1,
          '',
          defaultFund,
        ],
      ]
    : isStrictSub
      ? [
          [
            1,
            todayStr,
            'Pengeluaran',
            'Contoh: Pembelian ATK Kantor',
            defaultCat,
            defaultAcc,
            2,
            defaultUnit,
            sampleUnit1,
            { formula: `ROUND(G5*I5,${currMeta.decimals})`, result: sampleTotal1 },
            'Contoh baris pengeluaran (boleh dihapus)',
            currMeta.code,
            1,
            defaultProg,
            defaultFund,
          ],
        ]
      : [
          [
            1,
            todayStr,
            'Pengeluaran',
            'Contoh: Pembelian ATK Kantor',
            defaultCat,
            defaultAcc,
            2,
            defaultUnit,
            sampleUnit1,
            { formula: `ROUND(G5*I5,${currMeta.decimals})`, result: sampleTotal1 },
            'Contoh baris pengeluaran (boleh dihapus)',
            currMeta.code,
            1,
            defaultProg,
            defaultFund,
          ],
          [
            2,
            todayStr,
            'Pemasukan',
            'Contoh: Penerimaan Dana Eksternal',
            defaultCat,
            defaultAcc,
            1,
            'Nominal',
            sampleUnit2,
            { formula: `ROUND(G6*I6,${currMeta.decimals})`, result: sampleUnit2 },
            'Contoh pemasukan dana eksternal (boleh dihapus)',
            currMeta.code,
            1,
            '',
            defaultFund,
          ],
        ];

  sampleRows.forEach((vals, idx) => {
    const r = sheet.getRow(5 + idx);
    r.values = vals;
    r.height = 20;
    r.eachCell((cell, col) => {
      styleDataCell(cell);
      if (col === 1 || col === 2 || col === 3 || col === 8 || col === 12) cell.alignment = { horizontal: 'center' };
      if (col === 7 || col === 13) {
        cell.numFmt = '#,##0.##';
        cell.alignment = { horizontal: 'right' };
      }
      if (col === 9 || col === 10) {
        cell.numFmt = currMeta.excelNumFmt;
        cell.alignment = { horizontal: 'right' };
      }
    });
  });

  // Sheet 2: Referensi (Dynamic dropdown sources & concise instructions)
  const refSheet = workbook.addWorksheet('Referensi');
  const refHeader = refSheet.getRow(1);
  refHeader.values = ['Kategori Grup', 'Rekening Kas', 'Satuan', 'Program Grup', 'Sumber Dana', '', 'Panduan Pengisian', 'Keterangan'];
  styleTableHeaderRow(refHeader);

  const maxRefLen = Math.max(catNames.length, accNames.length, unitNames.length, progNames.length, fundNames.length, 7);
  const guideItems: Array<[string, string]> = [
    ['Tanggal', 'Format YYYY-MM-DD (contoh: 2026-12-10)'],
    ['Tipe', 'Pengeluaran, Pelunasan Piutang (wajib isi Program), atau Pemasukan (dana luar grup, kosongkan Program)'],
    ['Satuan', 'Gunakan "Nominal" (Jumlah 1) untuk transaksi uang langsung tanpa rincian item'],
    ['Program', 'Pilih program untuk Pagu Program / Pelunasan Piutang; kosongkan untuk Kas Umum atau Pemasukan'],
    ['Sumber Dana', 'Pilih sumber dana (Donatur, Yayasan, Kas Internal, dll)'],
    ['Kategori & Rekening', 'Pilih dari daftar grup; kategori baru bisa diketik langsung, rekening kosong = rekening utama'],
    ['Mata Uang & Kurs', `Opsional. Kosong = ${currMeta.code} (Kurs 1). Jika mata uang asing, isi kode & kurs ke ${currMeta.code}`],
  ];

  for (let i = 0; i < maxRefLen; i++) {
    const row = refSheet.getRow(i + 2);
    row.values = [
      catNames[i] ? sanitizeFormula(catNames[i]) : '',
      accNames[i] ? sanitizeFormula(accNames[i]) : '',
      unitNames[i] ? sanitizeFormula(unitNames[i]) : '',
      progNames[i] ? sanitizeFormula(progNames[i]) : '',
      fundNames[i] ? sanitizeFormula(fundNames[i]) : '',
      '',
      guideItems[i]?.[0] || '',
      guideItems[i]?.[1] || '',
    ];
    row.eachCell((cell, col) => {
      if (col !== 6) styleDataCell(cell);
    });
  }

  refSheet.columns = [
    { width: 24 },
    { width: 22 },
    { width: 14 },
    { width: 24 },
    { width: 22 },
    { width: 4 },
    { width: 18 },
    { width: 46 },
  ];

  // Apply Excel Data Validation dropdowns on Transaksi rows 5..500
  for (let r = 5; r <= 500; r++) {
    sheet.getCell(`C${r}`).dataValidation = {
      type: 'list',
      allowBlank: true,
      formulae: [tipeValidation],
    };
    if (catNames.length > 0) {
      sheet.getCell(`E${r}`).dataValidation = {
        type: 'list',
        allowBlank: true,
        showErrorMessage: false,
        formulae: [`Referensi!$A$2:$A$${catNames.length + 1}`],
      };
    }
    sheet.getCell(`F${r}`).dataValidation = {
      type: 'list',
      allowBlank: true,
      showErrorMessage: false,
      formulae: [`Referensi!$B$2:$B$${accNames.length + 1}`],
    };
    sheet.getCell(`H${r}`).dataValidation = {
      type: 'list',
      allowBlank: true,
      showErrorMessage: false,
      formulae: [`Referensi!$C$2:$C$${unitNames.length + 1}`],
    };
    sheet.getCell(`L${r}`).dataValidation = {
      type: 'list',
      allowBlank: true,
      showErrorMessage: false,
      formulae: [`"${SUPPORTED_CURRENCIES.join(',')}"`],
    };
    if (progNames.length > 0) {
      sheet.getCell(`N${r}`).dataValidation = {
        type: 'list',
        allowBlank: true,
        showErrorMessage: false,
        formulae: [`Referensi!$D$2:$D$${progNames.length + 1}`],
      };
    }
    if (fundNames.length > 0) {
      sheet.getCell(`O${r}`).dataValidation = {
        type: 'list',
        allowBlank: true,
        showErrorMessage: false,
        formulae: [`Referensi!$E$2:$E$${fundNames.length + 1}`],
      };
    }
  }

  sheet.columns = [
    { width: 6 },
    { width: 18 },
    { width: 14 },
    { width: 32 },
    { width: 22 },
    { width: 20 },
    { width: 10 },
    { width: 12 },
    { width: 18 },
    { width: 18 },
    { width: 28 },
    { width: 12 },
    { width: 12 },
    { width: 22 },
    { width: 22 },
  ];

  return workbook.xlsx.writeBuffer();
}

/**
 * Generate multi-sheet .xlsx export for a financial group
 */
export async function generateSafirExcelWorkbook(
  groupName: string,
  txList: ExportTransactionData[],
  categoriesList: Array<{ name: string; budgetAllocation?: number }>,
  options?: {
    currency?: string;
    organizationName?: string;
    programs?: Array<{
      name: string;
      budgetAllocation: number;
      expenseTotal: number;
      settlementTotal: number;
      remainingBudget: number;
    }>;
    fundingSources?: Array<{
      name: string;
      sourceType: string;
      inflow: number;
      outflow: number;
      net: number;
    }>;
    accounts?: Array<{
      name: string;
      accountType: string;
      bankName?: string | null;
      accountNumber: string | null;
      initialBalance: number;
      totalIn: number;
      totalOut: number;
      currentBalance: number;
    }>;
  }
): Promise<ExcelJS.Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'NextCash';
  workbook.lastModifiedBy = 'NextCash';
  workbook.created = new Date();
  workbook.modified = new Date();

  const currMeta = getCurrencyMeta(options?.currency);

  // ----------------------------------------------------
  // SHEET 1: Belanja
  // ----------------------------------------------------
  const belanjaSheet = workbook.addWorksheet('Belanja', {
    views: [{ state: 'frozen', ySplit: 4 }],
  });

  // Title block
  belanjaSheet.mergeCells('A1:U1');
  const titleCell = belanjaSheet.getCell('A1');
  titleCell.value = `BUKU KAS / LEDGER TRANSAKSI - ${groupName.toUpperCase()} (${currMeta.code})`;
  titleCell.font = { name: 'Arial', size: 14, bold: true, color: { argb: 'FF1E1B4B' } };
  titleCell.alignment = { horizontal: 'left', vertical: 'middle' };
  belanjaSheet.getRow(1).height = 28;

  belanjaSheet.mergeCells('A2:U2');
  const subtitleCell = belanjaSheet.getCell('A2');
  const orgPrefix = options?.organizationName ? `NextCash untuk ${options.organizationName}` : 'NextCash';
  subtitleCell.value = `${orgPrefix} | Mata Uang Grup: ${currMeta.code} (${currMeta.symbol}) | Diekspor pada: ${new Date().toLocaleString('id-ID')}`;
  subtitleCell.font = { name: 'Arial', size: 9, italic: true, color: { argb: 'FF475569' } };
  belanjaSheet.getRow(2).height = 18;

  // Header row at row 4
  const headers = [
    'No',
    'Tanggal (YYYY-MM-DD)',
    'Uraian / Deskripsi',
    'Jumlah',
    'Satuan',
    `Harga Satuan (${currMeta.symbol})`,
    `Total Harga (${currMeta.symbol})`,
    'Kategori',
    'Tipe',
    'Rekening',
    'Status Persetujuan',
    'Status Data',
    'Lampiran',
    'Dicatat Oleh',
    'Catatan / Verifikasi',
    'Mata Uang',
    'Nominal Asal',
    'Kurs',
    'Program',
    'Sumber Dana',
    'Alokasi',
  ];

  const headerRow = belanjaSheet.getRow(4);
  headerRow.values = headers;
  headerRow.height = 26;
  headerRow.eachCell((cell) => {
    cell.font = { name: 'Arial', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF1E1B4B' }, // Midnight Indigo 950
    };
    cell.alignment = { horizontal: 'center', vertical: 'middle' };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
      bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
      left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
      right: { style: 'thin', color: { argb: 'FFE2E8F0' } },
    };
  });

  // Populate data rows
  txList.forEach((tx, idx) => {
    const rowNumber = idx + 5; // starting at row 5
    const row = belanjaSheet.getRow(rowNumber);

    // Live Excel formula for Total Harga: ROUND(D{row} * F{row}, decimals)
    const totalFormula = `ROUND(D${rowNumber}*F${rowNumber},${currMeta.decimals})`;
    const txCurr = normalizeCurrency(tx.currency, currMeta.code);
    const txCurrMeta = getCurrencyMeta(txCurr);

    const allocationLabel =
      tx.type === 'INCOME'
        ? 'Dana Eksternal'
        : tx.expenseKind === 'DEBT_SETTLEMENT'
          ? 'Pelunasan Piutang'
          : tx.programName && tx.programName !== '-'
            ? 'Pagu Program'
            : 'Kas Umum';

    row.values = [
      idx + 1,
      tx.txDate,
      sanitizeFormula(tx.description),
      tx.quantity,
      sanitizeFormula(tx.unit),
      tx.unitPrice,
      { formula: totalFormula, result: tx.totalPrice },
      sanitizeFormula(tx.categoryName || 'Belum dikategorikan'),
      tx.type === 'INCOME' ? 'Pemasukan' : 'Pengeluaran',
      sanitizeFormula(tx.accountName || '-'),
      tx.approvalStatus === 'PENDING'
        ? 'Menunggu'
        : tx.approvalStatus === 'REJECTED'
          ? 'Ditolak'
          : 'Disetujui',
      tx.dataStatus === 'VERIFIED_DUPLICATE_OK'
        ? 'Terverifikasi'
        : tx.dataStatus === 'POTENTIAL_DUPLICATE'
          ? 'Indikasi Ganda'
          : tx.dataStatus === 'INCOMPLETE'
            ? 'Belum Lengkap'
            : 'OK',
      sanitizeFormula(tx.attachments || '-'),
      sanitizeFormula(tx.creatorName),
      sanitizeFormula(
        [tx.verificationNote, tx.conversionNote].filter(Boolean).join(' | ')
      ),
      txCurr,
      tx.originalTotalPrice ?? tx.totalPrice,
      tx.exchangeRate ?? 1,
      sanitizeFormula(tx.programName || '-'),
      sanitizeFormula(tx.fundingSourceName || '-'),
      allocationLabel,
    ];

    row.height = 22;
    row.eachCell((cell, colNumber) => {
      cell.font = { name: 'Arial', size: 9 };
      cell.border = {
        top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        right: { style: 'thin', color: { argb: 'FFE2E8F0' } },
      };

      // Number formatting
      if (colNumber === 1 || colNumber === 2 || colNumber === 5 || colNumber === 16) cell.alignment = { horizontal: 'center' };
      if (colNumber === 4 || colNumber === 18) {
        cell.numFmt = '#,##0.##';
        cell.alignment = { horizontal: 'right' };
      }
      if (colNumber === 6 || colNumber === 7) {
        cell.numFmt = currMeta.excelNumFmt;
        cell.alignment = { horizontal: 'right' };
      }
      if (colNumber === 17) {
        cell.numFmt = txCurrMeta.excelNumFmt;
        cell.alignment = { horizontal: 'right' };
      }
      if (colNumber === 9 || colNumber === 11 || colNumber === 21) cell.alignment = { horizontal: 'center' };
      if (colNumber === 12) {
        cell.alignment = { horizontal: 'center' };
        if (tx.dataStatus === 'POTENTIAL_DUPLICATE') {
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFFBEB' } };
          cell.font = { name: 'Arial', size: 9, bold: true, color: { argb: 'FF92400E' } };
        } else if (tx.dataStatus === 'INCOMPLETE') {
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFF1F2' } };
          cell.font = { name: 'Arial', size: 9, bold: true, color: { argb: 'FF9F1239' } };
        } else if (tx.dataStatus === 'VERIFIED_DUPLICATE_OK' || tx.dataStatus === 'OK') {
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFECFDF5' } };
          cell.font = { name: 'Arial', size: 9, color: { argb: 'FF065F46' } };
        }
      }
    });
  });

  // Total summary row at bottom of Belanja
  const lastDataRow = Math.max(txList.length + 4, 5);
  const sumRowNumber = lastDataRow + 1;
  const sumRow = belanjaSheet.getRow(sumRowNumber);
  sumRow.getCell(3).value = 'TOTAL KESELURUHAN';
  sumRow.getCell(3).font = { name: 'Arial', size: 10, bold: true, color: { argb: 'FF0F172A' } };
  sumRow.getCell(7).value = { formula: `SUM(G5:G${lastDataRow})` };
  sumRow.getCell(7).font = { name: 'Arial', size: 10, bold: true, color: { argb: 'FF1E1B4B' } };
  sumRow.getCell(7).numFmt = currMeta.excelNumFmt;
  sumRow.height = 24;

  belanjaSheet.columns = [
    { width: 6 },  // No
    { width: 14 }, // Tanggal
    { width: 34 }, // Uraian
    { width: 10 }, // Qty
    { width: 10 }, // Satuan
    { width: 16 }, // Harga Satuan
    { width: 18 }, // Total Harga
    { width: 20 }, // Kategori
    { width: 14 }, // Tipe
    { width: 18 }, // Rekening
    { width: 16 }, // Status Persetujuan
    { width: 18 }, // Status Data
    { width: 24 }, // Lampiran
    { width: 18 }, // Dicatat Oleh
    { width: 28 }, // Catatan
    { width: 12 }, // Mata Uang
    { width: 16 }, // Nominal Asal
    { width: 12 }, // Kurs
    { width: 22 }, // Program
    { width: 22 }, // Sumber Dana
    { width: 18 }, // Alokasi
  ];

  // ----------------------------------------------------
  // SHEET 2: Ringkasan (Executive Summary with SUMIFS / COUNTIFS)
  // ----------------------------------------------------
  const ringkasanSheet = workbook.addWorksheet('Ringkasan');

  ringkasanSheet.mergeCells('A1:E1');
  const rTitleCell = ringkasanSheet.getCell('A1');
  rTitleCell.value = `RINGKASAN EKSEKUTIF BELANJA - ${groupName.toUpperCase()}`;
  rTitleCell.font = { name: 'Arial', size: 14, bold: true, color: { argb: 'FF1E1B4B' } };
  ringkasanSheet.getRow(1).height = 28;

  const rHeaders = ['No', 'Kategori Transaksi', 'Jumlah Transaksi', `Total Belanja (${currMeta.symbol})`, '% dari Total'];
  const rHeaderRow = ringkasanSheet.getRow(3);
  rHeaderRow.values = rHeaders;
  rHeaderRow.height = 24;
  rHeaderRow.eachCell((cell) => {
    cell.font = { name: 'Arial', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF1E1B4B' },
    };
    cell.alignment = { horizontal: 'center', vertical: 'middle' };
  });

  // Categories + "Belum dikategorikan"
  const catNames = [...categoriesList.map((c) => c.name), 'Belum dikategorikan'];
  catNames.forEach((catName, idx) => {
    const rowNum = idx + 4;
    const row = ringkasanSheet.getRow(rowNum);

    // Live Excel SUMIFS and COUNTIFS filtered by EXPENSE rows
    const countFormula = `COUNTIFS(Belanja!$H$5:$H$${lastDataRow}, B${rowNum}, Belanja!$I$5:$I$${lastDataRow}, "Pengeluaran")`;
    const sumFormula = `SUMIFS(Belanja!$G$5:$G$${lastDataRow}, Belanja!$H$5:$H$${lastDataRow}, B${rowNum}, Belanja!$I$5:$I$${lastDataRow}, "Pengeluaran")`;
    const percentFormula = `IF(D$${catNames.length + 4}>0, D${rowNum}/D$${catNames.length + 4}, 0)`;

    row.values = [
      idx + 1,
      sanitizeFormula(catName),
      { formula: countFormula },
      { formula: sumFormula },
      { formula: percentFormula },
    ];

    row.height = 20;
    row.eachCell((cell, colNumber) => {
      cell.font = { name: 'Arial', size: 9 };
      cell.border = {
        top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        right: { style: 'thin', color: { argb: 'FFE2E8F0' } },
      };
      if (colNumber === 1) cell.alignment = { horizontal: 'center' };
      if (colNumber === 3) {
        cell.alignment = { horizontal: 'right' };
        cell.numFmt = '#,##0';
      }
      if (colNumber === 4) {
        cell.alignment = { horizontal: 'right' };
        cell.numFmt = currMeta.excelNumFmt;
      }
      if (colNumber === 5) {
        cell.alignment = { horizontal: 'right' };
        cell.numFmt = '0.0%';
      }
    });
  });

  // Summary Row on Ringkasan
  const summaryRowIndex = catNames.length + 4;
  const totalSummaryRow = ringkasanSheet.getRow(summaryRowIndex);
  totalSummaryRow.values = [
    '',
    'TOTAL KESELURUHAN PENGELUARAN',
    { formula: `SUM(C4:C${summaryRowIndex - 1})` },
    { formula: `SUM(D4:D${summaryRowIndex - 1})` },
    { formula: `SUM(E4:E${summaryRowIndex - 1})` },
  ];
  totalSummaryRow.height = 24;
  totalSummaryRow.eachCell((cell, colNumber) => {
    cell.font = { name: 'Arial', size: 10, bold: true, color: { argb: 'FF1E1B4B' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8FAFC' } };
    if (colNumber === 3) cell.numFmt = '#,##0';
    if (colNumber === 4) cell.numFmt = currMeta.excelNumFmt;
    if (colNumber === 5) cell.numFmt = '0.0%';
    cell.border = {
      top: { style: 'medium', color: { argb: 'FF1E1B4B' } },
      bottom: { style: 'medium', color: { argb: 'FF1E1B4B' } },
    };
  });

  // Reconciliation Check Card
  const reconRowIndex = summaryRowIndex + 3;
  ringkasanSheet.mergeCells(`A${reconRowIndex}:D${reconRowIndex}`);
  const reconHeader = ringkasanSheet.getCell(`A${reconRowIndex}`);
  reconHeader.value = 'STATUS REKONSILIASI AKUNTANSI';
  reconHeader.font = { name: 'Arial', size: 11, bold: true, color: { argb: 'FFFFFFFF' } };
  reconHeader.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E1B4B' } };

  const reconCheckRow = ringkasanSheet.getRow(reconRowIndex + 1);
  reconCheckRow.getCell(1).value = 'Selisih (Pengeluaran Ledger vs Tabel Ringkasan):';
  reconCheckRow.getCell(3).value = {
    formula: `SUMIFS(Belanja!G5:G${lastDataRow}, Belanja!I5:I${lastDataRow}, "Pengeluaran") - D${summaryRowIndex}`,
  };
  reconCheckRow.getCell(3).numFmt = currMeta.excelNumFmt;
  reconCheckRow.getCell(3).font = { name: 'Arial', size: 10, bold: true };

  reconCheckRow.getCell(4).value = {
    formula: `IF(SUMIFS(Belanja!G5:G${lastDataRow}, Belanja!I5:I${lastDataRow}, "Pengeluaran")=D${summaryRowIndex}, "OK - Sama (Rekonsiliasi Sempurna)", "PERINGATAN: Terjadi Selisih!")`,
  };
  reconCheckRow.getCell(4).font = { name: 'Arial', size: 10, bold: true, color: { argb: 'FF065F46' } };

  ringkasanSheet.columns = [
    { width: 6 },  // No
    { width: 28 }, // Kategori
    { width: 18 }, // Jumlah Transaksi
    { width: 22 }, // Total Belanja
    { width: 16 }, // % dari Total
  ];

  // ----------------------------------------------------
  // SHEET 3: Ringkasan Program (Pagu Anggaran)
  // ----------------------------------------------------
  if (options?.programs && options.programs.length > 0) {
    const progSheet = workbook.addWorksheet('Ringkasan Program');
    const progHeader = progSheet.getRow(1);
    progHeader.values = [
      'Program',
      `Pagu Anggaran (${currMeta.symbol})`,
      `Total Keluar (${currMeta.symbol})`,
      `Sisa Pagu (${currMeta.symbol})`,
      'Serapan (%)',
    ];
    styleTableHeaderRow(progHeader);
    options.programs.forEach((p, idx) => {
      const r = progSheet.getRow(idx + 2);
      const netSpent = Math.max(0, p.expenseTotal - p.settlementTotal);
      const utilPct = p.budgetAllocation > 0 ? Number(((netSpent / p.budgetAllocation) * 100).toFixed(1)) : 0;
      r.values = [
        sanitizeFormula(p.name),
        p.budgetAllocation,
        p.expenseTotal,
        p.remainingBudget,
        utilPct,
      ];
      r.height = 20;
      r.eachCell((cell, col) => {
        styleDataCell(cell);
        if (col >= 2 && col <= 4) {
          cell.numFmt = currMeta.excelNumFmt;
          cell.alignment = { horizontal: 'right' };
        }
        if (col === 5) {
          cell.numFmt = '0.0';
          cell.alignment = { horizontal: 'right' };
        }
      });
    });
    progSheet.columns = [{ width: 28 }, { width: 20 }, { width: 20 }, { width: 20 }, { width: 14 }];
  }

  // ----------------------------------------------------
  // SHEET 4: Ringkasan Sumber Dana
  // ----------------------------------------------------
  if (options?.fundingSources && options.fundingSources.length > 0) {
    const fundSheet = workbook.addWorksheet('Ringkasan Sumber Dana');
    const fundHeader = fundSheet.getRow(1);
    fundHeader.values = [
      'Sumber Dana',
      'Tipe',
      `Total Masuk (${currMeta.symbol})`,
      `Total Keluar (${currMeta.symbol})`,
      `Arus Bersih (${currMeta.symbol})`,
    ];
    styleTableHeaderRow(fundHeader);
    options.fundingSources.forEach((f, idx) => {
      const r = fundSheet.getRow(idx + 2);
      r.values = [
        sanitizeFormula(f.name),
        f.sourceType,
        f.inflow,
        f.outflow,
        f.net,
      ];
      r.height = 20;
      r.eachCell((cell, col) => {
        styleDataCell(cell);
        if (col >= 3) {
          cell.numFmt = currMeta.excelNumFmt;
          cell.alignment = { horizontal: 'right' };
        }
      });
    });
    fundSheet.columns = [{ width: 26 }, { width: 14 }, { width: 20 }, { width: 20 }, { width: 20 }];
  }

  // ----------------------------------------------------
  // SHEET 4: Saldo Rekening (Multi-Account Cash Position)
  // ----------------------------------------------------
  if (options?.accounts && options.accounts.length > 0) {
    const accSheet = workbook.addWorksheet('Saldo Rekening');
    const accHeader = accSheet.getRow(1);
    accHeader.values = ['Rekening', 'Tipe', 'No. Rekening', 'Saldo Awal', 'Total Masuk', 'Total Keluar', 'Saldo Akhir'];
    styleTableHeaderRow(accHeader);
    options.accounts.forEach((a, idx) => {
      const r = accSheet.getRow(idx + 2);
      r.values = [
        sanitizeFormula(a.name),
        a.bankName ? `${a.accountType} (${sanitizeFormula(a.bankName)})` : a.accountType,
        a.accountNumber ? sanitizeFormula(a.accountNumber) : '-',
        a.initialBalance,
        a.totalIn,
        a.totalOut,
        a.currentBalance,
      ];
      r.height = 20;
      r.eachCell((cell, col) => {
        styleDataCell(cell);
        if (col >= 4) {
          cell.numFmt = currMeta.excelNumFmt;
          cell.alignment = { horizontal: 'right' };
        }
      });
    });
    accSheet.columns = [
      { width: 26 },
      { width: 14 },
      { width: 18 },
      { width: 18 },
      { width: 18 },
      { width: 18 },
      { width: 18 },
    ];
  }

  return await workbook.xlsx.writeBuffer();
}

const MAX_XLSX_ENTRIES = 200;
const MAX_XLSX_UNCOMPRESSED_BYTES = 25 * 1024 * 1024;
const MAX_IMPORT_ROWS = 2000;

function validateXlsxArchiveLimits(buffer: Buffer): void {
  if (
    buffer.length < 22 ||
    buffer[0] !== 0x50 ||
    buffer[1] !== 0x4b ||
    buffer[2] !== 0x03 ||
    buffer[3] !== 0x04
  ) {
    throw new Error('Format file tidak valid: Berkas bukan arsip .xlsx yang sah');
  }

  // Locate End of Central Directory (EOCD: 0x06054b50) within last 64KB
  const minOffset = Math.max(0, buffer.length - 65557);
  let eocdOffset = -1;
  for (let i = buffer.length - 22; i >= minOffset; i--) {
    if (
      buffer[i] === 0x50 &&
      buffer[i + 1] === 0x4b &&
      buffer[i + 2] === 0x05 &&
      buffer[i + 3] === 0x06
    ) {
      eocdOffset = i;
      break;
    }
  }

  if (eocdOffset === -1) {
    throw new Error('Format file tidak valid: Struktur arsip .xlsx rusak');
  }

  const totalEntries = buffer.readUInt16LE(eocdOffset + 10);
  const centralDirOffset = buffer.readUInt32LE(eocdOffset + 16);

  if (totalEntries > MAX_XLSX_ENTRIES) {
    throw new Error(`Arsip .xlsx melebihi batas maksimum ${MAX_XLSX_ENTRIES} entri`);
  }

  let offset = centralDirOffset;
  let totalUncompressed = 0;
  for (let idx = 0; idx < totalEntries; idx++) {
    if (offset + 46 > buffer.length) {
      throw new Error('Format file tidak valid: Direktori arsip .xlsx rusak');
    }
    if (
      buffer[offset] !== 0x50 ||
      buffer[offset + 1] !== 0x4b ||
      buffer[offset + 2] !== 0x01 ||
      buffer[offset + 3] !== 0x02
    ) {
      throw new Error('Format file tidak valid: Entri direktori .xlsx tidak valid');
    }
    const uncompressedSize = buffer.readUInt32LE(offset + 24);
    totalUncompressed += uncompressedSize;
    if (totalUncompressed > MAX_XLSX_UNCOMPRESSED_BYTES) {
      throw new Error('Ukuran isi arsip .xlsx setelah dekompresi melebihi batas maksimum 25MB');
    }
    const fileNameLen = buffer.readUInt16LE(offset + 28);
    const extraLen = buffer.readUInt16LE(offset + 30);
    const commentLen = buffer.readUInt16LE(offset + 32);
    offset += 46 + fileNameLen + extraLen + commentLen;
  }
}

/**
 * Dry-run parse and validate uploaded Excel file
 */
export async function parseAndValidateExcel(
  buffer: Buffer,
  groupId: string,
  categories?: Array<{ id: string; name: string }>,
  accounts?: Array<{ id: string; name: string; isDefault?: number }>,
  groupCurrency = 'IDR',
  hierarchyOptions?: { groupType?: 'MAIN' | 'SUB'; parentId?: string | null }
) {
  validateXlsxArchiveLimits(buffer);

  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer as any);

  const worksheet =
    workbook.getWorksheet('Transaksi') ||
    workbook.getWorksheet('Belanja') ||
    workbook.worksheets[0];
  if (!worksheet) {
    throw new Error('Format file tidak valid: Lembar kerja tidak ditemukan');
  }

  // Find header row (search first 10 rows for "Tanggal" or "Uraian")
  let headerRowIndex = -1;
  const colMap: Record<string, number> = {};

  for (let r = 1; r <= 10; r++) {
    const row = worksheet.getRow(r);
    const rowValues = row.values as Array<unknown>;
    if (Array.isArray(rowValues)) {
      rowValues.forEach((val, colIdx) => {
        if (typeof val === 'string') {
          const str = val.trim().toLowerCase();
          if (str.includes('tanggal')) colMap.date = colIdx;
          if (str.includes('uraian') || str.includes('deskripsi')) colMap.description = colIdx;
          if (str.includes('harga satuan') || str.includes('unit price')) {
            colMap.unitPrice = colIdx;
          } else if (str.includes('satuan') || str === 'unit') {
            colMap.unit = colIdx;
          }
          if (str.includes('jumlah') || str.includes('qty') || str.includes('kuantitas')) colMap.quantity = colIdx;
          if (str.includes('total')) colMap.totalPrice = colIdx;
          if (str.includes('kategori')) colMap.category = colIdx;
          if (str.includes('program')) colMap.program = colIdx;
          if (str.includes('sumber dana') || str.includes('funding')) colMap.fundingSource = colIdx;
          if (str.includes('rekening') || str.includes('account') || str === 'kas') colMap.account = colIdx;
          if (str.includes('tipe')) colMap.type = colIdx;
          if (str.includes('alokasi') || str === 'jenis' || str.includes('expense kind')) colMap.allocation = colIdx;
          if (str.includes('catatan') || str.includes('keterangan')) colMap.note = colIdx;
          if (str.includes('mata uang') || str === 'currency') colMap.currency = colIdx;
          if (str === 'kurs' || str.includes('exchange rate') || str === 'rate') colMap.exchangeRate = colIdx;
        }
      });
      if (colMap.description !== undefined && (colMap.date !== undefined || colMap.totalPrice !== undefined)) {
        headerRowIndex = r;
        break;
      }
    }
  }

  if (headerRowIndex === -1) {
    throw new Error('Kolom tidak terdeteksi. Pastikan file memiliki baris judul dengan "Tanggal", "Uraian", "Jumlah", dsb.');
  }

  const catList = categories || db
    .select({ id: groupCategories.id, name: groupCategories.name })
    .from(groupCategories)
    .where(eq(groupCategories.groupId, groupId))
    .all();

  const categoryByName = new Map(catList.map((c) => [c.name.toLowerCase().trim(), c.id]));

  const treasuryGroupId = hierarchyOptions?.parentId || groupId;

  const accList = accounts || db
    .select({ id: cashAccounts.id, name: cashAccounts.name, isDefault: cashAccounts.isDefault })
    .from(cashAccounts)
    .where(eq(cashAccounts.groupId, treasuryGroupId))
    .all();

  const accountByName = new Map(accList.map((a) => [a.name.toLowerCase().trim(), a]));
  const defaultAccount = accList.find((a) => a.isDefault === 1) || accList[0] || null;
  const newCategorySet = new Set<string>();

  const progList = db
    .select({ id: groupPrograms.id, name: groupPrograms.name })
    .from(groupPrograms)
    .where(eq(groupPrograms.groupId, groupId))
    .all();
  const programByName = new Map(progList.map((p) => [p.name.toLowerCase().trim(), p]));

  const fundList = db
    .select({ id: fundingSources.id, name: fundingSources.name })
    .from(fundingSources)
    .where(eq(fundingSources.groupId, treasuryGroupId))
    .all();
  const fundingByName = new Map(fundList.map((f) => [f.name.toLowerCase().trim(), f]));

  const parsedRows: Array<{
    rowNum: number;
    txDate: string;
    description: string;
    categoryId: string | null;
    categoryName: string;
    isNewCategory: boolean;
    programId: string | null;
    programName: string;
    fundingSourceId: string | null;
    fundingSourceName: string;
    accountId: string | null;
    accountName: string;
    quantity: number;
    unit: string;
    unitPrice: number;
    totalPrice: number;
    currency: string;
    exchangeRate: number;
    originalUnitPrice: number | null;
    originalTotalPrice: number | null;
    type: 'EXPENSE' | 'INCOME';
    expenseKind: 'REGULAR' | 'DEBT_SETTLEMENT';
    note: string;
    status: 'OK' | 'INCOMPLETE' | 'POTENTIAL_DUPLICATE';
    errors: string[];
  }> = [];

  const existingTxs = db
    .select({
      id: transactions.id,
      txDate: transactions.txDate,
      description: transactions.description,
      totalPrice: transactions.totalPrice,
    })
    .from(transactions)
    .where(eq(transactions.groupId, groupId))
    .all();

  const internalSeen = new Map<string, number>();

  worksheet.eachRow((row, rowNumber) => {
    if (rowNumber <= headerRowIndex) return;
    if (parsedRows.length >= MAX_IMPORT_ROWS) {
      throw new Error('Jumlah baris melebihi batas maksimum 2.000 baris per impor');
    }

    const getVal = (col?: number) => {
      if (!col) return '';
      const cell = row.getCell(col);
      if (cell.value && typeof cell.value === 'object' && 'result' in cell.value) {
        return (cell.value as any).result;
      }
      return cell.value;
    };

    const rawDate = getVal(colMap.date);
    const rawDesc = getVal(colMap.description);
    const rawQty = getVal(colMap.quantity);
    const rawUnit = getVal(colMap.unit);
    const rawPrice = getVal(colMap.unitPrice);
    const rawTotal = getVal(colMap.totalPrice);
    const rawCat = getVal(colMap.category);
    const rawProg = getVal(colMap.program);
    const rawFund = getVal(colMap.fundingSource);
    const rawAcc = getVal(colMap.account);
    const rawType = getVal(colMap.type);
    const rawNote = getVal(colMap.note);
    const rawCurrency = getVal(colMap.currency);
    const rawExchangeRate = getVal(colMap.exchangeRate);

    // Skip empty rows and exported summary rows
    if (!rawDesc && !rawTotal && !rawDate) return;
    if (!rawDate && String(rawDesc || '').trim().toUpperCase().startsWith('TOTAL')) return;

    // Date parsing
    let txDate = '';
    if (rawDate instanceof Date) {
      txDate = rawDate.toISOString().split('T')[0];
    } else if (typeof rawDate === 'string') {
      const match = rawDate.trim().match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
      if (match) {
        txDate = `${match[1]}-${match[2].padStart(2, '0')}-${match[3].padStart(2, '0')}`;
      } else {
        txDate = rawDate.trim();
      }
    } else if (typeof rawDate === 'number') {
      // Excel serial date conversion
      const date = new Date(Math.round((rawDate - 25569) * 86400 * 1000));
      txDate = date.toISOString().split('T')[0];
    }

    const baseCurrency = normalizeCurrency(groupCurrency);
    const rawCurrencyStr = String(rawCurrency || '').trim().toUpperCase();
    const hasInvalidCurrency = Boolean(rawCurrencyStr) && !isSupportedCurrency(rawCurrencyStr);
    const rowCurrency = rawCurrencyStr && isSupportedCurrency(rawCurrencyStr) ? rawCurrencyStr : baseCurrency;
    const isForeign = rowCurrency !== baseCurrency;
    const parsedRate = Number(rawExchangeRate);
    const exchangeRate = isForeign ? (Number.isFinite(parsedRate) && parsedRate > 0 ? parsedRate : 0) : 1;

    const description = unescapeFormula(String(rawDesc || '').trim());
    let quantity = Math.max(0, Number(rawQty) || 1);
    let unit = String(rawUnit || 'Unit').trim();
    let inputUnitPrice = Math.max(0, Number(rawPrice) || 0);
    let inputTotalPrice = roundForCurrency(Math.max(0, Number(rawTotal) || 0), rowCurrency);

    if (unit.toLowerCase() === 'nominal') {
      unit = 'Nominal';
      quantity = 1;
      if (inputTotalPrice > 0) {
        inputUnitPrice = inputTotalPrice;
      } else if (inputUnitPrice > 0) {
        inputTotalPrice = roundForCurrency(inputUnitPrice, rowCurrency);
      }
    } else if (inputTotalPrice === 0 && inputUnitPrice > 0) {
      inputTotalPrice = roundForCurrency(quantity * inputUnitPrice, rowCurrency);
    } else if (inputUnitPrice === 0 && inputTotalPrice > 0 && quantity > 0) {
      inputUnitPrice = inputTotalPrice / quantity;
    }

    let originalUnitPrice: number | null = null;
    let originalTotalPrice: number | null = null;
    let unitPrice = inputUnitPrice;
    let totalPrice = inputTotalPrice;

    if (isForeign) {
      originalUnitPrice = inputUnitPrice;
      originalTotalPrice = inputTotalPrice;
      if (exchangeRate > 0) {
        totalPrice = roundForCurrency(inputTotalPrice * exchangeRate, baseCurrency);
        unitPrice = quantity > 0 ? totalPrice / quantity : totalPrice;
      } else {
        totalPrice = 0;
        unitPrice = 0;
      }
    }

    const categoryName = String(rawCat || '').trim();
    const categoryId = categoryByName.get(categoryName.toLowerCase()) || null;
    const isNewCategory =
      Boolean(categoryName) &&
      !categoryId &&
      categoryName.toLowerCase() !== 'belum dikategorikan';
    if (isNewCategory) {
      newCategorySet.add(categoryName);
    }

    const rawAccName = String(rawAcc || '').trim();
    const matchedAccount = rawAccName ? accountByName.get(rawAccName.toLowerCase()) : undefined;
    const resolvedAcc = matchedAccount || defaultAccount;
    const accountId = resolvedAcc?.id || null;
    const accountName = resolvedAcc?.name || rawAccName || '-';

    const typeStr = String(rawType || '').trim().toLowerCase();
    const allocStr = String(getVal(colMap.allocation) || '').trim().toLowerCase();
    const isDebtSettlement =
      typeStr.includes('pelunasan') ||
      typeStr.includes('piutang') ||
      typeStr.includes('debt_settlement') ||
      allocStr.includes('pelunasan') ||
      allocStr.includes('piutang') ||
      allocStr.includes('debt_settlement');
    const isIncome =
      !isDebtSettlement &&
      (typeStr.includes('pemasukan') || typeStr.includes('income') || typeStr === 'masuk');

    const type: 'EXPENSE' | 'INCOME' = isIncome ? 'INCOME' : 'EXPENSE';
    const expenseKind: 'REGULAR' | 'DEBT_SETTLEMENT' = isDebtSettlement ? 'DEBT_SETTLEMENT' : 'REGULAR';

    const rawProgName = String(rawProg || '').trim();
    const matchedProg = rawProgName && rawProgName !== '-' ? programByName.get(rawProgName.toLowerCase()) : undefined;
    // INCOME is strictly external inflow with no program allocation
    const programId = type === 'EXPENSE' ? matchedProg?.id || null : null;
    const programName = type === 'EXPENSE' ? matchedProg?.name || '' : '';

    const rawFundName = String(rawFund || '').trim();
    const matchedFund = rawFundName && rawFundName !== '-' ? fundingByName.get(rawFundName.toLowerCase()) : undefined;
    const fundingSourceId = matchedFund?.id || null;
    const fundingSourceName = matchedFund?.name || '';

    const note = unescapeFormula(String(rawNote || '').trim());

    const errors: string[] = [];
    if (!txDate) errors.push('Tanggal tidak valid');
    if (!description) errors.push('Uraian tidak boleh kosong');
    if (quantity <= 0) errors.push('Jumlah harus lebih dari 0');
    if (hasInvalidCurrency) errors.push(`Mata uang "${rawCurrencyStr}" tidak didukung`);
    if (isForeign && exchangeRate <= 0) errors.push('Kurs konversi harus lebih dari 0 untuk mata uang asing');
    if (isForeign ? (originalTotalPrice || 0) <= 0 : totalPrice <= 0) errors.push('Total harga harus lebih dari 0');
    if (type === 'EXPENSE' && rawProgName && rawProgName !== '-' && !matchedProg) {
      errors.push(`Program "${rawProgName}" tidak ditemukan pada grup ini`);
    }
    if (expenseKind === 'DEBT_SETTLEMENT' && !programId) {
      errors.push('Program wajib diisi untuk Pelunasan Piutang');
    }
    if (hierarchyOptions?.groupType === 'MAIN' && type === 'EXPENSE') {
      errors.push('Grup Utama hanya menerima Pemasukan. Pengeluaran dicatat melalui Sub-Grup.');
    }
    if (hierarchyOptions?.groupType === 'SUB' && hierarchyOptions?.parentId && type === 'INCOME') {
      errors.push('Sub-Grup hanya menerima Pengeluaran / Pelunasan Piutang. Pemasukan dicatat melalui Grup Utama.');
    }

    let status: 'OK' | 'INCOMPLETE' | 'POTENTIAL_DUPLICATE' = errors.length > 0 ? 'INCOMPLETE' : 'OK';

    // Duplicate check
    const normDesc = normalizeDescription(description);
    const dupKey = `${txDate}|${normDesc}|${totalPrice}`;

    const alreadyInDb = existingTxs.some(
      (et) => et.txDate === txDate && et.totalPrice === totalPrice && normalizeDescription(et.description) === normDesc
    );
    const alreadyInBatch = (internalSeen.get(dupKey) || 0) > 0;
    internalSeen.set(dupKey, (internalSeen.get(dupKey) || 0) + 1);

    if (status === 'OK' && (alreadyInDb || alreadyInBatch)) {
      status = 'POTENTIAL_DUPLICATE';
    }

    parsedRows.push({
      rowNum: rowNumber,
      txDate,
      description,
      categoryId,
      categoryName,
      isNewCategory,
      programId,
      programName,
      fundingSourceId,
      fundingSourceName,
      accountId,
      accountName,
      quantity,
      unit,
      unitPrice,
      totalPrice,
      currency: rowCurrency,
      exchangeRate: exchangeRate || 1,
      originalUnitPrice,
      originalTotalPrice,
      type,
      expenseKind,
      note,
      status,
      errors,
    });
  });

  const validCount = parsedRows.filter((r) => r.status === 'OK').length;
  const duplicateCount = parsedRows.filter((r) => r.status === 'POTENTIAL_DUPLICATE').length;
  const incompleteCount = parsedRows.filter((r) => r.status === 'INCOMPLETE').length;

  return {
    totalRows: parsedRows.length,
    validCount,
    duplicateCount,
    incompleteCount,
    newCategoryNames: Array.from(newCategorySet),
    rows: parsedRows,
  };
}

/**
 * Commit parsed rows to SQLite inside a single transaction
 */
export async function commitImportedRows(
  groupId: string,
  userId: string,
  rows: Array<{
    txDate: string;
    description: string;
    categoryId: string | null;
    categoryName?: string | null;
    programId?: string | null;
    fundingSourceId?: string | null;
    accountId?: string | null;
    quantity: number;
    unit: string;
    unitPrice: number;
    totalPrice: number;
    currency?: string;
    exchangeRate?: number;
    originalUnitPrice?: number | null;
    originalTotalPrice?: number | null;
    type: 'EXPENSE' | 'INCOME';
    expenseKind?: 'REGULAR' | 'DEBT_SETTLEMENT';
    note?: string;
  }>,
  options?: {
    approvalEnabled?: number;
    approvalThreshold?: number;
    isEditorRequiringApproval?: boolean;
    autoCreateCategories?: boolean;
    groupCurrency?: string;
  }
) {
  const insertedIds: string[] = [];
  const defaultAccountId = getDefaultAccountId(groupId);
  const approvalThreshold = options?.approvalThreshold || 0;
  const checkApproval = Boolean(options?.isEditorRequiringApproval && options?.approvalEnabled === 1);

  db.transaction((tx) => {
    const existingCatMap = new Map<string, string>();
    if (options?.autoCreateCategories) {
      const existingCats = tx
        .select({ id: groupCategories.id, name: groupCategories.name })
        .from(groupCategories)
        .where(eq(groupCategories.groupId, groupId))
        .all();
      for (const c of existingCats) {
        existingCatMap.set(c.name.toLowerCase().trim(), c.id);
      }
    }

    for (const r of rows) {
      let resolvedCategoryId = r.categoryId;
      if (!resolvedCategoryId && options?.autoCreateCategories && r.categoryName) {
        const cleanCatName = r.categoryName.trim().slice(0, 80);
        const catKey = cleanCatName.toLowerCase();
        if (cleanCatName && catKey !== 'belum dikategorikan') {
          if (existingCatMap.has(catKey)) {
            resolvedCategoryId = existingCatMap.get(catKey)!;
          } else {
            const newCatId = uuidv4();
            tx.insert(groupCategories)
              .values({
                id: newCatId,
                groupId,
                name: cleanCatName,
                type: r.type === 'INCOME' ? 'INCOME' : 'EXPENSE',
                budgetAllocation: 0,
              })
              .run();
            existingCatMap.set(catKey, newCatId);
            resolvedCategoryId = newCatId;
          }
        }
      }

      const id = uuidv4();
      insertedIds.push(id);
      const approvalStatus = checkApproval && r.totalPrice >= approvalThreshold ? 'PENDING' : 'APPROVED';
      const convNote =
        r.currency && r.originalTotalPrice != null && r.exchangeRate && options?.groupCurrency
          ? buildConversionNote({
              sourceCurrency: r.currency,
              targetCurrency: options.groupCurrency,
              originalTotalPrice: r.originalTotalPrice,
              exchangeRate: r.exchangeRate,
            })
          : null;
      const resolvedExpenseKind =
        r.type === 'EXPENSE' && r.expenseKind === 'DEBT_SETTLEMENT' ? 'DEBT_SETTLEMENT' : 'REGULAR';
      const resolvedProgramId = r.type === 'EXPENSE' ? r.programId || null : null;

      tx.insert(transactions)
        .values({
          id,
          groupId,
          txDate: r.txDate,
          type: r.type,
          expenseKind: resolvedExpenseKind,
          description: r.description,
          categoryId: resolvedCategoryId,
          programId: resolvedProgramId,
          fundingSourceId: r.fundingSourceId || null,
          accountId: r.accountId || defaultAccountId,
          quantity: r.quantity,
          unit: r.unit || 'Unit',
          unitPrice: r.unitPrice,
          totalPrice: r.totalPrice,
          currency: r.currency || options?.groupCurrency || 'IDR',
          exchangeRate: r.exchangeRate || 1,
          originalUnitPrice: r.originalUnitPrice ?? null,
          originalTotalPrice: r.originalTotalPrice ?? null,
          conversionNote: convNote,
          dataStatus: 'OK', // will be evaluated by recalculateGroupAnomalies
          approvalStatus,
          verificationNote: r.note || null,
          createdBy: userId,
          updatedBy: userId,
        })
        .run();
    }
  }, { behavior: 'immediate' });

  // Re-run anomaly checks
  recalculateGroupAnomalies(groupId);

  return insertedIds.length;
}

function styleTableHeaderRow(row: ExcelJS.Row) {
  row.height = 24;
  row.eachCell((cell) => {
    cell.font = { name: 'Arial', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF1F2937' },
    };
    cell.alignment = { horizontal: 'center', vertical: 'middle' };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FFDFE3E8' } },
      bottom: { style: 'thin', color: { argb: 'FFDFE3E8' } },
      left: { style: 'thin', color: { argb: 'FFDFE3E8' } },
      right: { style: 'thin', color: { argb: 'FFDFE3E8' } },
    };
  });
}

function styleDataCell(cell: ExcelJS.Cell) {
  cell.font = { name: 'Arial', size: 9, color: { argb: 'FF111827' } };
  cell.border = {
    top: { style: 'thin', color: { argb: 'FFECEFF2' } },
    bottom: { style: 'thin', color: { argb: 'FFECEFF2' } },
    left: { style: 'thin', color: { argb: 'FFECEFF2' } },
    right: { style: 'thin', color: { argb: 'FFECEFF2' } },
  };
}

/**
 * Generate Excel (.xlsx) export for Group Documents / Receipt Vault
 */
export async function generateDocumentsExcelWorkbook(
  groupName: string,
  docs: Array<{
    title: string;
    mimeType: string;
    fileSize: number;
    transactionId: string | null;
    txDate: string | null;
    txDescription: string | null;
    txTotalPrice: number | null;
    note: string | null;
    uploaderName: string;
    createdAt: string;
  }>,
  organizationName?: string,
  currency = 'IDR'
): Promise<ExcelJS.Buffer> {
  const currMeta = getCurrencyMeta(currency);
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'NextCash';
  workbook.created = new Date();

  const sheet = workbook.addWorksheet('Arsip Dokumen', {
    views: [{ state: 'frozen', ySplit: 4 }],
  });

  sheet.mergeCells('A1:K1');
  const titleCell = sheet.getCell('A1');
  titleCell.value = `ARSIP DOKUMEN & STRUK - ${groupName.toUpperCase()}`;
  titleCell.font = { name: 'Arial', size: 13, bold: true, color: { argb: 'FF111827' } };
  sheet.getRow(1).height = 24;

  sheet.mergeCells('A2:K2');
  const subCell = sheet.getCell('A2');
  const docBrand = organizationName ? `NextCash untuk ${organizationName}` : 'NextCash';
  subCell.value = `${docBrand} | Diekspor pada: ${new Date().toLocaleString('id-ID')} | Total: ${docs.length} dokumen`;
  subCell.font = { name: 'Arial', size: 9, italic: true, color: { argb: 'FF6B7280' } };
  sheet.getRow(2).height = 18;

  const headers = [
    'No',
    'Nama Dokumen',
    'Tipe File',
    'Ukuran (KB)',
    'Status Kaitan',
    'Tanggal Transaksi',
    'Uraian Transaksi',
    `Nominal (${currMeta.symbol})`,
    'Catatan',
    'Diunggah Oleh',
    'Waktu Unggah',
  ];
  const headerRow = sheet.getRow(4);
  headerRow.values = headers;
  styleTableHeaderRow(headerRow);

  docs.forEach((d, idx) => {
    const row = sheet.getRow(idx + 5);
    row.values = [
      idx + 1,
      sanitizeFormula(d.title),
      d.mimeType,
      Number(((d.fileSize || 0) / 1024).toFixed(1)),
      d.transactionId ? 'Terkait Transaksi' : 'Belum Terkait',
      d.txDate || '-',
      d.txDescription ? sanitizeFormula(d.txDescription) : '-',
      d.txTotalPrice ?? 0,
      d.note ? sanitizeFormula(d.note) : '',
      sanitizeFormula(d.uploaderName),
      d.createdAt,
    ];
    row.height = 20;
    row.eachCell((cell, colNumber) => {
      styleDataCell(cell);
      if (colNumber === 1 || colNumber === 6) cell.alignment = { horizontal: 'center' };
      if (colNumber === 4) {
        cell.numFmt = '#,##0.0';
        cell.alignment = { horizontal: 'right' };
      }
      if (colNumber === 8) {
        cell.numFmt = currMeta.excelNumFmt;
        cell.alignment = { horizontal: 'right' };
      }
    });
  });

  sheet.columns = [
    { width: 6 },
    { width: 32 },
    { width: 16 },
    { width: 13 },
    { width: 18 },
    { width: 16 },
    { width: 32 },
    { width: 16 },
    { width: 24 },
    { width: 20 },
    { width: 22 },
  ];

  return workbook.xlsx.writeBuffer();
}

/**
 * Generate 4-sheet Monthly Financial Report Excel (.xlsx)
 */
export async function generateMonthlyReportExcelWorkbook(
  report: {
    period: string;
    prevPeriod: string;
    isClosed: boolean;
    groupName: string;
    currency?: string;
    budgetLimit: number;
    current: {
      totalExpense: number;
      totalIncome: number;
      netCashflow: number;
      totalTransfer: number;
      txCount: number;
    };
    previous: {
      totalExpense: number;
      totalIncome: number;
      netCashflow: number;
    };
    budgetVsActual: Array<{
      name: string;
      budgetAllocation: number;
      actual: number;
      settlementTotal?: number;
      prevActual: number;
      variance: number;
      utilizationPct: number;
    }>;
    fundingSourceSummary?: Array<{
      name: string;
      sourceType: string;
      inflow: number;
      outflow: number;
      netFlow?: number;
      net?: number;
    }>;
    accountCashflow: Array<{
      name: string;
      accountType: string;
      bankName?: string | null;
      accountNumber: string | null;
      openingBalance: number;
      inflow: number;
      outflow: number;
      transferIn: number;
      transferOut: number;
      closingBalance: number;
    }>;
  },
  txRows: Array<{
    txDate: string;
    type: string;
    expenseKind?: string | null;
    description: string;
    categoryName: string;
    programName?: string;
    fundingSourceName?: string;
    accountName: string;
    quantity: number;
    unit: string;
    unitPrice: number;
    totalPrice: number;
    currency?: string | null;
    exchangeRate?: number | null;
    originalTotalPrice?: number | null;
    conversionNote?: string | null;
    attachments: string;
    verificationNote: string | null;
  }>,
  organizationName?: string
): Promise<ExcelJS.Buffer> {
  const currMeta = getCurrencyMeta(report.currency);
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'NextCash';
  workbook.created = new Date();

  // Sheet 1: Ringkasan
  const s1 = workbook.addWorksheet('Ringkasan');
  s1.mergeCells('A1:D1');
  s1.getCell('A1').value = `LAPORAN KEUANGAN BULANAN - ${report.groupName.toUpperCase()} (${currMeta.code})`;
  s1.getCell('A1').font = { name: 'Arial', size: 13, bold: true, color: { argb: 'FF111827' } };
  s1.getRow(1).height = 24;

  s1.mergeCells('A2:D2');
  const repBrand = organizationName ? `NextCash untuk ${organizationName}` : 'NextCash';
  s1.getCell('A2').value = `${repBrand} | Periode: ${report.period} (Status: ${report.isClosed ? 'Ditutup Buku' : 'Terbuka'}) | Pembanding: ${report.prevPeriod}`;
  s1.getCell('A2').font = { name: 'Arial', size: 9, italic: true, color: { argb: 'FF6B7280' } };

  const s1Header = s1.getRow(4);
  s1Header.values = ['Metrik', `Periode ${report.period}`, `Periode ${report.prevPeriod}`, 'Selisih'];
  styleTableHeaderRow(s1Header);

  const summaryRows = [
    ['Total Pengeluaran', report.current.totalExpense, report.previous.totalExpense, report.current.totalExpense - report.previous.totalExpense],
    ['Total Pemasukan', report.current.totalIncome, report.previous.totalIncome, report.current.totalIncome - report.previous.totalIncome],
    ['Arus Kas Bersih', report.current.netCashflow, report.previous.netCashflow, report.current.netCashflow - report.previous.netCashflow],
    ['Transfer Internal', report.current.totalTransfer, 0, report.current.totalTransfer],
    ['Batas Anggaran Grup', report.budgetLimit, report.budgetLimit, 0],
  ];
  summaryRows.forEach((r, idx) => {
    const row = s1.getRow(idx + 5);
    row.values = r;
    row.height = 20;
    row.eachCell((cell, col) => {
      styleDataCell(cell);
      if (col >= 2) {
        cell.numFmt = currMeta.excelNumFmt;
        cell.alignment = { horizontal: 'right' };
      }
    });
  });
  s1.columns = [{ width: 28 }, { width: 20 }, { width: 20 }, { width: 20 }];

  // Sheet 2: Saldo Rekening
  const s2 = workbook.addWorksheet('Saldo Rekening');
  const s2Header = s2.getRow(1);
  s2Header.values = ['Rekening', 'Tipe', 'No. Rekening', 'Saldo Awal', 'Masuk', 'Keluar', 'Transfer Bersih', 'Saldo Akhir'];
  styleTableHeaderRow(s2Header);
  report.accountCashflow.forEach((a, idx) => {
    const row = s2.getRow(idx + 2);
    row.values = [
      sanitizeFormula(a.name),
      a.bankName ? `${a.accountType} (${sanitizeFormula(a.bankName)})` : a.accountType,
      a.accountNumber ? sanitizeFormula(a.accountNumber) : '-',
      a.openingBalance,
      a.inflow,
      a.outflow,
      a.transferIn - a.transferOut,
      a.closingBalance,
    ];
    row.height = 20;
    row.eachCell((cell, col) => {
      styleDataCell(cell);
      if (col >= 4) {
        cell.numFmt = currMeta.excelNumFmt;
        cell.alignment = { horizontal: 'right' };
      }
    });
  });
  s2.columns = [
    { width: 26 },
    { width: 14 },
    { width: 18 },
    { width: 18 },
    { width: 18 },
    { width: 18 },
    { width: 18 },
    { width: 18 },
  ];

  // Sheet 3: Realisasi vs Anggaran
  const s3 = workbook.addWorksheet('Realisasi vs Anggaran');
  const s3Header = s3.getRow(1);
  s3Header.values = [
    'Program',
    `Pagu Anggaran (${currMeta.symbol})`,
    `Realisasi (${currMeta.symbol})`,
    `Bulan Lalu (${currMeta.symbol})`,
    `Sisa Pagu (${currMeta.symbol})`,
    'Serapan (%)',
  ];
  styleTableHeaderRow(s3Header);
  report.budgetVsActual.forEach((b, idx) => {
    const row = s3.getRow(idx + 2);
    row.values = [
      sanitizeFormula(b.name),
      b.budgetAllocation,
      b.actual,
      b.prevActual,
      b.variance,
      b.utilizationPct,
    ];
    row.height = 20;
    row.eachCell((cell, col) => {
      styleDataCell(cell);
      if (col >= 2 && col <= 5) {
        cell.numFmt = currMeta.excelNumFmt;
        cell.alignment = { horizontal: 'right' };
      }
      if (col === 6) {
        cell.numFmt = '0.0';
        cell.alignment = { horizontal: 'right' };
      }
    });
  });
  s3.columns = [{ width: 26 }, { width: 18 }, { width: 18 }, { width: 18 }, { width: 18 }, { width: 14 }];

  // Sheet 3b: Sumber Dana (when present)
  if (report.fundingSourceSummary && report.fundingSourceSummary.length > 0) {
    const sFund = workbook.addWorksheet('Sumber Dana');
    const sFundHeader = sFund.getRow(1);
    sFundHeader.values = [
      'Sumber Dana',
      'Tipe',
      `Masuk (${currMeta.symbol})`,
      `Keluar (${currMeta.symbol})`,
      `Arus Bersih (${currMeta.symbol})`,
    ];
    styleTableHeaderRow(sFundHeader);
    report.fundingSourceSummary.forEach((f, idx) => {
      const row = sFund.getRow(idx + 2);
      row.values = [
        sanitizeFormula(f.name),
        f.sourceType,
        f.inflow,
        f.outflow,
        f.netFlow ?? f.net ?? f.inflow - f.outflow,
      ];
      row.height = 20;
      row.eachCell((cell, col) => {
        styleDataCell(cell);
        if (col >= 3) {
          cell.numFmt = currMeta.excelNumFmt;
          cell.alignment = { horizontal: 'right' };
        }
      });
    });
    sFund.columns = [{ width: 26 }, { width: 14 }, { width: 18 }, { width: 18 }, { width: 18 }];
  }

  // Sheet 4: Transaksi
  const s4 = workbook.addWorksheet('Transaksi', {
    views: [{ state: 'frozen', ySplit: 1 }],
  });
  const s4Header = s4.getRow(1);
  s4Header.values = [
    'No',
    'Tanggal',
    'Tipe',
    'Alokasi',
    'Uraian',
    'Program',
    'Kategori',
    'Sumber Dana',
    'Rekening',
    'Jumlah',
    'Satuan',
    `Harga Satuan (${currMeta.symbol})`,
    `Total Harga (${currMeta.symbol})`,
    'Mata Uang',
    'Nominal Asal',
    'Kurs',
    'Dokumen Lampiran',
    'Catatan',
  ];
  styleTableHeaderRow(s4Header);
  txRows.forEach((t, idx) => {
    const row = s4.getRow(idx + 2);
    const txCurr = normalizeCurrency(t.currency, currMeta.code);
    const txCurrMeta = getCurrencyMeta(txCurr);
    const typeLabel = t.type === 'INCOME' ? 'Pemasukan' : t.type === 'TRANSFER' ? 'Transfer' : 'Pengeluaran';
    const allocLabel =
      t.type === 'INCOME'
        ? 'Dana Eksternal'
        : t.type === 'TRANSFER'
          ? 'Transfer Internal'
          : t.expenseKind === 'DEBT_SETTLEMENT'
            ? 'Pelunasan Piutang'
            : t.programName && t.programName !== '-'
              ? 'Pagu Program'
              : 'Kas Umum';
    row.values = [
      idx + 1,
      t.txDate,
      typeLabel,
      allocLabel,
      sanitizeFormula(t.description),
      sanitizeFormula(t.programName || '-'),
      sanitizeFormula(t.categoryName),
      sanitizeFormula(t.fundingSourceName || '-'),
      sanitizeFormula(t.accountName),
      t.quantity,
      sanitizeFormula(t.unit),
      t.unitPrice,
      t.totalPrice,
      txCurr,
      t.originalTotalPrice ?? t.totalPrice,
      t.exchangeRate ?? 1,
      sanitizeFormula(t.attachments || '-'),
      sanitizeFormula([t.verificationNote, t.conversionNote].filter(Boolean).join(' | ')),
    ];
    row.height = 20;
    row.eachCell((cell, col) => {
      styleDataCell(cell);
      if (col === 1 || col === 2 || col === 3 || col === 4 || col === 14) cell.alignment = { horizontal: 'center' };
      if (col === 10 || col === 16) {
        cell.numFmt = '#,##0.##';
        cell.alignment = { horizontal: 'right' };
      }
      if (col === 12 || col === 13) {
        cell.numFmt = currMeta.excelNumFmt;
        cell.alignment = { horizontal: 'right' };
      }
      if (col === 15) {
        cell.numFmt = txCurrMeta.excelNumFmt;
        cell.alignment = { horizontal: 'right' };
      }
    });
  });
  s4.columns = [
    { width: 6 },
    { width: 13 },
    { width: 13 },
    { width: 18 },
    { width: 32 },
    { width: 22 },
    { width: 20 },
    { width: 20 },
    { width: 22 },
    { width: 10 },
    { width: 10 },
    { width: 16 },
    { width: 18 },
    { width: 12 },
    { width: 16 },
    { width: 12 },
    { width: 28 },
    { width: 24 },
  ];

  return workbook.xlsx.writeBuffer();
}
