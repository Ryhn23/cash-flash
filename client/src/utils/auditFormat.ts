import type { AuditLogItem } from '../types/index.js';
import { formatCurrency, formatExchangeRate, formatDateIndo, formatQuantity, type LocaleLang } from './format.js';

export interface AuditChangeRow {
  label: string;
  oldValue?: string;
  newValue?: string;
  singleValue?: string;
}

export interface FormattedAuditEntry {
  label: string;
  dot: string;
  summary: string;
  changes: AuditChangeRow[];
}

const IGNORED_FIELDS = new Set([
  'id',
  'userId',
  'categoryId',
  'programId',
  'fundingSourceId',
  'verifiedBy',
  'updatedAt',
  'createdAt',
  'calcMode',
  'normalizedDesc',
  'dataStatus',
]);

const FIELD_LABELS: Record<LocaleLang, Record<string, string>> = {
  id: {
    name: 'Nama',
    description: 'Deskripsi',
    budgetLimit: 'Batas Anggaran',
    budgetAllocation: 'Pagu Anggaran',
    programName: 'Program',
    fundingSourceName: 'Sumber Dana',
    sourceType: 'Tipe Sumber Dana',
    totalPrice: 'Total Harga',
    unitPrice: 'Harga Satuan',
    currency: 'Mata Uang',
    exchangeRate: 'Kurs Konversi',
    originalUnitPrice: 'Harga Satuan Asal',
    originalTotalPrice: 'Total Nominal Asal',
    conversionNote: 'Catatan Konversi',
    openingConversionNote: 'Catatan Konversi Saldo Awal',
    quantity: 'Jumlah',
    unit: 'Satuan',
    txDate: 'Tanggal',
    type: 'Tipe',
    expenseKind: 'Jenis Pengeluaran',
    verificationNote: 'Catatan',
    receiptPath: 'Bukti Transaksi',
    rowCount: 'Jumlah Baris',
    email: 'Email',
    userEmail: 'Email',
    systemRole: 'Peran Sistem',
    groupRole: 'Peran Grup',
    isActive: 'Status Akun',
    isArchived: 'Status Grup',
    slug: 'Kode Grup',
    message: 'Keterangan',
    accountType: 'Tipe Rekening',
    bankName: 'Nama Bank',
    initialBalance: 'Saldo Awal',
    approvalEnabled: 'Persetujuan Wajib',
    approvalThreshold: 'Batas Persetujuan',
    approvalNote: 'Catatan Persetujuan',
    period: 'Periode',
    note: 'Catatan',
  },
  en: {
    name: 'Name',
    description: 'Description',
    budgetLimit: 'Budget Limit',
    budgetAllocation: 'Budget Cap',
    programName: 'Program',
    fundingSourceName: 'Funding Source',
    sourceType: 'Source Type',
    totalPrice: 'Total Price',
    unitPrice: 'Unit Price',
    currency: 'Currency',
    exchangeRate: 'Exchange Rate',
    originalUnitPrice: 'Original Unit Price',
    originalTotalPrice: 'Original Total',
    conversionNote: 'Conversion Note',
    openingConversionNote: 'Opening Conversion Note',
    quantity: 'Quantity',
    unit: 'Unit',
    txDate: 'Date',
    type: 'Type',
    expenseKind: 'Expense Kind',
    verificationNote: 'Notes',
    receiptPath: 'Receipt File',
    rowCount: 'Row Count',
    email: 'Email',
    userEmail: 'Email',
    systemRole: 'System Role',
    groupRole: 'Group Role',
    isActive: 'Account Status',
    isArchived: 'Group Status',
    slug: 'Group Code',
    message: 'Details',
    accountType: 'Account Type',
    bankName: 'Bank Name',
    initialBalance: 'Opening Balance',
    approvalEnabled: 'Approval Required',
    approvalThreshold: 'Approval Threshold',
    approvalNote: 'Approval Note',
    period: 'Period',
    note: 'Note',
  },
};

const ROLE_LABELS: Record<LocaleLang, Record<string, string>> = {
  id: {
    GROUP_MANAGER: 'Pengelola',
    EDITOR: 'Editor',
    VIEWER: 'Pengamat',
    SUPER_ADMIN: 'Admin Utama',
    USER: 'Pengguna Biasa',
  },
  en: {
    GROUP_MANAGER: 'Manager',
    EDITOR: 'Editor',
    VIEWER: 'Viewer',
    SUPER_ADMIN: 'Super Admin',
    USER: 'Standard User',
  },
};

function safeParseJson(raw: string | null | undefined): Record<string, any> | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, any>;
    }
    return null;
  } catch {
    return null;
  }
}

function formatFieldValue(
  key: string,
  val: unknown,
  lang: LocaleLang,
  groupCurrency = 'IDR',
  txCurrency?: string
): string {
  if (val === null || val === undefined || val === '') return '-';

  if (key === 'budgetLimit' || key === 'budgetAllocation' || key === 'totalPrice' || key === 'unitPrice' || key === 'initialBalance' || key === 'approvalThreshold') {
    const num = Number(val);
    return Number.isFinite(num) ? formatCurrency(num, groupCurrency, lang) : String(val);
  }

  if (key === 'originalTotalPrice' || key === 'originalUnitPrice') {
    const num = Number(val);
    return Number.isFinite(num) ? formatCurrency(num, txCurrency || groupCurrency, lang) : String(val);
  }

  if (key === 'exchangeRate') {
    const num = Number(val);
    return Number.isFinite(num) ? formatExchangeRate(num, lang) : String(val);
  }

  if (key === 'quantity') {
    const num = Number(val);
    return Number.isFinite(num) ? formatQuantity(num, lang) : String(val);
  }

  if (key === 'txDate') {
    return formatDateIndo(String(val), lang);
  }

  if (key === 'type') {
    if (val === 'EXPENSE') return lang === 'en' ? 'Expense' : 'Pengeluaran';
    if (val === 'INCOME') return lang === 'en' ? 'Income' : 'Pemasukan';
  }

  if (key === 'expenseKind') {
    if (val === 'DEBT_SETTLEMENT') {
      return lang === 'en' ? 'Program Deficit Settlement' : 'Pelunasan Piutang Pagu';
    }
    return lang === 'en' ? 'Regular' : 'Belanja';
  }

  if (key === 'systemRole' || key === 'groupRole') {
    return ROLE_LABELS[lang][String(val)] || String(val);
  }

  if (key === 'isActive') {
    return Number(val) === 1
      ? lang === 'en' ? 'Active' : 'Aktif'
      : lang === 'en' ? 'Inactive' : 'Nonaktif';
  }

  if (key === 'isArchived') {
    return Number(val) === 1
      ? lang === 'en' ? 'Archived' : 'Diarsipkan'
      : lang === 'en' ? 'Active' : 'Aktif';
  }

  if (key === 'rowCount') {
    return lang === 'en' ? `${val} rows` : `${val} baris`;
  }

  return String(val);
}

function getActionMeta(action: string, lang: LocaleLang): { label: string; dot: string } {
  const isEn = lang === 'en';
  switch (action) {
    case 'CREATE_TRANSACTION':
      return { label: isEn ? 'Added transaction' : 'Menambah transaksi', dot: 'bg-[#15803D]' };
    case 'UPDATE_TRANSACTION':
      return { label: isEn ? 'Updated transaction' : 'Mengubah transaksi', dot: 'bg-[#1F2937]' };
    case 'DELETE_TRANSACTION':
      return { label: isEn ? 'Deleted transaction' : 'Menghapus transaksi', dot: 'bg-[#C92A2A]' };
    case 'VERIFY_DUPLICATE_OK':
      return { label: isEn ? 'Verified transaction' : 'Memverifikasi transaksi sah', dot: 'bg-[#D97706]' };
    case 'UPLOAD_RECEIPT':
      return { label: isEn ? 'Uploaded receipt' : 'Mengunggah lampiran nota', dot: 'bg-[#15803D]' };
    case 'IMPORT_EXCEL_TRANSACTIONS':
      return { label: isEn ? 'Imported Excel data' : 'Mengimpor data Excel', dot: 'bg-[#1F2937]' };
    case 'CREATE_GROUP':
      return { label: isEn ? 'Created group' : 'Membuat grup baru', dot: 'bg-[#15803D]' };
    case 'UPDATE_GROUP':
      return { label: isEn ? 'Updated group settings' : 'Mengubah pengaturan grup', dot: 'bg-[#1F2937]' };
    case 'DELETE_GROUP':
      return { label: isEn ? 'Deleted group' : 'Menghapus grup', dot: 'bg-[#C92A2A]' };
    case 'CREATE_CATEGORY':
      return { label: isEn ? 'Added category' : 'Menambah kategori', dot: 'bg-[#15803D]' };
    case 'CREATE_PROGRAM':
      return { label: isEn ? 'Added program' : 'Menambah program', dot: 'bg-[#15803D]' };
    case 'UPDATE_PROGRAM':
      return { label: isEn ? 'Updated program' : 'Mengubah program', dot: 'bg-[#1F2937]' };
    case 'DELETE_PROGRAM':
      return { label: isEn ? 'Deleted program' : 'Menghapus program', dot: 'bg-[#C92A2A]' };
    case 'CREATE_FUNDING_SOURCE':
      return { label: isEn ? 'Added funding source' : 'Menambah sumber dana', dot: 'bg-[#15803D]' };
    case 'UPDATE_FUNDING_SOURCE':
      return { label: isEn ? 'Updated funding source' : 'Mengubah sumber dana', dot: 'bg-[#1F2937]' };
    case 'DELETE_FUNDING_SOURCE':
      return { label: isEn ? 'Deleted funding source' : 'Menghapus sumber dana', dot: 'bg-[#C92A2A]' };
    case 'ADD_GROUP_MEMBER':
      return { label: isEn ? 'Added group member' : 'Menambah anggota grup', dot: 'bg-[#15803D]' };
    case 'UPDATE_MEMBER_ROLE':
      return { label: isEn ? 'Updated member role' : 'Mengubah peran anggota', dot: 'bg-[#1F2937]' };
    case 'REMOVE_MEMBER':
      return { label: isEn ? 'Removed member' : 'Mengeluarkan anggota', dot: 'bg-[#C92A2A]' };
    case 'CREATE_USER':
      return { label: isEn ? 'Created user account' : 'Membuat akun pengguna', dot: 'bg-[#15803D]' };
    case 'UPDATE_USER':
      return { label: isEn ? 'Updated user account' : 'Memperbarui akun pengguna', dot: 'bg-[#1F2937]' };
    case 'DELETE_USER':
      return { label: isEn ? 'Deleted user account' : 'Menghapus akun pengguna', dot: 'bg-[#C92A2A]' };
    case 'SEED_INITIAL_DATA':
      return { label: isEn ? 'Initialized seed data' : 'Inisialisasi data awal', dot: 'bg-[#6B7280]' };
    case 'CREATE_ACCOUNT':
      return { label: isEn ? 'Added cash account' : 'Menambah rekening kas', dot: 'bg-[#15803D]' };
    case 'UPDATE_ACCOUNT':
      return { label: isEn ? 'Updated cash account' : 'Mengubah rekening kas', dot: 'bg-[#1F2937]' };
    case 'DELETE_ACCOUNT':
      return { label: isEn ? 'Deleted cash account' : 'Menghapus rekening kas', dot: 'bg-[#C92A2A]' };
    case 'APPROVE_TRANSACTION':
      return { label: isEn ? 'Approved transaction' : 'Menyetujui transaksi', dot: 'bg-[#15803D]' };
    case 'REJECT_TRANSACTION':
      return { label: isEn ? 'Rejected transaction' : 'Menolak transaksi', dot: 'bg-[#C92A2A]' };
    case 'CLOSE_PERIOD':
      return { label: isEn ? 'Closed period' : 'Menutup buku periode', dot: 'bg-[#1F2937]' };
    case 'REOPEN_PERIOD':
      return { label: isEn ? 'Reopened period' : 'Membuka kembali periode', dot: 'bg-[#D97706]' };
    case 'UPLOAD_DOCUMENT':
      return { label: isEn ? 'Uploaded document' : 'Mengunggah dokumen', dot: 'bg-[#15803D]' };
    case 'UPDATE_DOCUMENT':
      return { label: isEn ? 'Updated document' : 'Mengubah dokumen', dot: 'bg-[#1F2937]' };
    case 'DELETE_DOCUMENT':
      return { label: isEn ? 'Deleted document' : 'Menghapus dokumen', dot: 'bg-[#C92A2A]' };
    default:
      return { label: action.replace(/_/g, ' ').toLowerCase(), dot: 'bg-[#6B7280]' };
  }
}

function buildSummary(
  action: string,
  oldObj: Record<string, any> | null,
  newObj: Record<string, any> | null,
  lang: LocaleLang,
  groupCurrency = 'IDR'
): string {
  const isEn = lang === 'en';
  switch (action) {
    case 'CREATE_TRANSACTION': {
      const desc = newObj?.description ? `"${newObj.description}"` : isEn ? 'new transaction' : 'transaksi baru';
      const total =
        newObj?.totalPrice !== undefined
          ? isEn
            ? ` (${formatCurrency(Number(newObj.totalPrice), groupCurrency, lang)})`
            : ` senilai ${formatCurrency(Number(newObj.totalPrice), groupCurrency, lang)}`
          : '';
      const conv = newObj?.conversionNote ? ` — ${newObj.conversionNote}` : '';
      return isEn ? `Added ${desc}${total}${conv}` : `Menambahkan ${desc}${total}${conv}`;
    }
    case 'UPDATE_TRANSACTION': {
      const desc = newObj?.description || oldObj?.description;
      return desc
        ? isEn
          ? `Updated transaction "${desc}"`
          : `Memperbarui transaksi "${desc}"`
        : isEn
        ? 'Updated transaction details'
        : 'Memperbarui data transaksi';
    }
    case 'DELETE_TRANSACTION': {
      const desc = oldObj?.description ? `"${oldObj.description}"` : isEn ? 'transaction' : 'transaksi';
      const total = oldObj?.totalPrice !== undefined ? ` (${formatCurrency(Number(oldObj.totalPrice), groupCurrency, lang)})` : '';
      return isEn ? `Deleted ${desc}${total}` : `Menghapus ${desc}${total}`;
    }
    case 'VERIFY_DUPLICATE_OK': {
      const note = newObj?.verificationNote ? `: "${newObj.verificationNote}"` : '';
      return isEn ? `Marked transaction as not duplicate${note}` : `Menandai transaksi bukan ganda${note}`;
    }
    case 'UPLOAD_RECEIPT':
      return isEn ? 'Attached receipt file to transaction' : 'Melampirkan bukti transaksi';
    case 'IMPORT_EXCEL_TRANSACTIONS': {
      const count = newObj?.rowCount;
      if (isEn) {
        return count !== undefined ? `Imported ${count} transactions from Excel` : 'Imported transactions from Excel';
      }
      return count !== undefined ? `Mengimpor ${count} transaksi dari berkas Excel` : 'Mengimpor transaksi dari Excel';
    }
    case 'CREATE_GROUP': {
      const name = newObj?.name ? `"${newObj.name}"` : isEn ? 'new group' : 'baru';
      const curr = newObj?.currency || groupCurrency;
      const budget =
        newObj?.budgetLimit !== undefined
          ? isEn
            ? ` (Budget ${formatCurrency(Number(newObj.budgetLimit), curr, lang)})`
            : ` (Anggaran ${formatCurrency(Number(newObj.budgetLimit), curr, lang)})`
          : '';
      return isEn ? `Created group ${name}${budget}` : `Grup ${name} dibuat${budget}`;
    }
    case 'UPDATE_GROUP': {
      const curr = newObj?.currency || oldObj?.currency || groupCurrency;
      if (newObj?.budgetLimit !== undefined && oldObj?.budgetLimit !== newObj.budgetLimit) {
        return isEn
          ? `Budget limit changed to ${formatCurrency(Number(newObj.budgetLimit), curr, lang)}`
          : `Batas anggaran diubah menjadi ${formatCurrency(Number(newObj.budgetLimit), curr, lang)}`;
      }
      if (newObj?.name) {
        return isEn ? `Updated group "${newObj.name}" settings` : `Pengaturan grup "${newObj.name}" diperbarui`;
      }
      return isEn ? 'Updated group settings' : 'Pengaturan grup diperbarui';
    }
    case 'DELETE_GROUP': {
      const name = oldObj?.name ? `"${oldObj.name}"` : isEn ? 'group' : 'grup';
      return isEn ? `Deleted group ${name}` : `Menghapus grup ${name}`;
    }
    case 'CREATE_CATEGORY': {
      const name = newObj?.name ? `"${newObj.name}"` : isEn ? 'new category' : 'baru';
      return isEn ? `Added category ${name}` : `Menambah kategori ${name}`;
    }
    case 'CREATE_PROGRAM': {
      const name = newObj?.name ? `"${newObj.name}"` : isEn ? 'new program' : 'baru';
      return isEn ? `Added program ${name}` : `Menambah program ${name}`;
    }
    case 'UPDATE_PROGRAM': {
      const name = newObj?.name || oldObj?.name || '-';
      return isEn ? `Updated program "${name}"` : `Memperbarui program "${name}"`;
    }
    case 'DELETE_PROGRAM': {
      const name = oldObj?.name || '-';
      return isEn ? `Deleted program "${name}"` : `Menghapus program "${name}"`;
    }
    case 'CREATE_FUNDING_SOURCE': {
      const name = newObj?.name ? `"${newObj.name}"` : isEn ? 'new funding source' : 'baru';
      return isEn ? `Added funding source ${name}` : `Menambah sumber dana ${name}`;
    }
    case 'UPDATE_FUNDING_SOURCE': {
      const name = newObj?.name || oldObj?.name || '-';
      return isEn ? `Updated funding source "${name}"` : `Memperbarui sumber dana "${name}"`;
    }
    case 'DELETE_FUNDING_SOURCE': {
      const name = oldObj?.name || '-';
      return isEn ? `Deleted funding source "${name}"` : `Menghapus sumber dana "${name}"`;
    }
    case 'ADD_GROUP_MEMBER': {
      const email = newObj?.userEmail || (isEn ? 'user' : 'pengguna');
      const roleLabel = newObj?.groupRole ? ROLE_LABELS[lang][newObj.groupRole] || newObj.groupRole : '';
      return roleLabel
        ? isEn
          ? `Added ${email} as ${roleLabel}`
          : `Menambahkan ${email} sebagai ${roleLabel}`
        : isEn
        ? `Added ${email}`
        : `Menambahkan ${email}`;
    }
    case 'UPDATE_MEMBER_ROLE': {
      const role = newObj?.groupRole ? ROLE_LABELS[lang][newObj.groupRole] || newObj.groupRole : '-';
      return isEn ? `Member role changed to ${role}` : `Peran anggota diubah menjadi ${role}`;
    }
    case 'REMOVE_MEMBER':
      return isEn ? 'Removed member from group' : 'Mengeluarkan anggota dari grup';
    case 'CREATE_USER': {
      const name = newObj?.name || newObj?.email || (isEn ? 'new user' : 'pengguna baru');
      return isEn ? `Created account for ${name}` : `Membuat akun untuk ${name}`;
    }
    case 'UPDATE_USER': {
      const name = newObj?.name || oldObj?.name || (isEn ? 'user' : 'pengguna');
      return isEn ? `Updated profile/access for ${name}` : `Memperbarui profil/akses ${name}`;
    }
    case 'DELETE_USER': {
      const name = oldObj?.name || oldObj?.email || (isEn ? 'user' : 'pengguna');
      return isEn ? `Deleted account ${name}` : `Menghapus akun ${name}`;
    }
    case 'SEED_INITIAL_DATA':
      return isEn ? 'Initialized default workspace data' : newObj?.message || 'Inisialisasi data awal sistem';
    case 'CREATE_ACCOUNT':
      return isEn
        ? `Added account "${newObj?.name || '-'}"`
        : `Menambah rekening "${newObj?.name || '-'}"`;
    case 'UPDATE_ACCOUNT':
      return isEn
        ? `Updated account "${newObj?.name || oldObj?.name || '-'}"`
        : `Memperbarui rekening "${newObj?.name || oldObj?.name || '-'}"`;
    case 'DELETE_ACCOUNT':
      return isEn
        ? `Deleted account "${oldObj?.name || '-'}"`
        : `Menghapus rekening "${oldObj?.name || '-'}"`;
    case 'APPROVE_TRANSACTION':
      return isEn
        ? `Approved "${newObj?.description || '-'}"`
        : `Menyetujui "${newObj?.description || '-'}"`;
    case 'REJECT_TRANSACTION':
      return isEn
        ? `Rejected "${newObj?.description || '-'}"`
        : `Menolak "${newObj?.description || '-'}"`;
    case 'CLOSE_PERIOD':
      return isEn
        ? `Closed accounting period ${newObj?.period || ''}`
        : `Menutup buku periode ${newObj?.period || ''}`;
    case 'REOPEN_PERIOD':
      return isEn
        ? `Reopened accounting period ${oldObj?.period || ''}`
        : `Membuka kembali periode ${oldObj?.period || ''}`;
    case 'UPLOAD_DOCUMENT':
      return isEn
        ? `Uploaded document "${newObj?.title || '-'}"`
        : `Mengunggah dokumen "${newObj?.title || '-'}"`;
    case 'UPDATE_DOCUMENT':
      return isEn
        ? `Updated document "${newObj?.title || oldObj?.title || '-'}"`
        : `Memperbarui dokumen "${newObj?.title || oldObj?.title || '-'}"`;
    case 'DELETE_DOCUMENT':
      return isEn
        ? `Deleted document "${oldObj?.title || '-'}"`
        : `Menghapus dokumen "${oldObj?.title || '-'}"`;
    default:
      return isEn ? 'System activity recorded' : 'Aktivitas sistem tercatat';
  }
}

function buildChanges(
  oldObj: Record<string, any> | null,
  newObj: Record<string, any> | null,
  lang: LocaleLang,
  groupCurrency = 'IDR'
): AuditChangeRow[] {
  const rows: AuditChangeRow[] = [];
  const labels = FIELD_LABELS[lang];
  const pwLabel = lang === 'en' ? 'Password' : 'Kata Sandi';

  if (oldObj && newObj) {
    const keys = new Set([...Object.keys(oldObj), ...Object.keys(newObj)]);
    for (const key of keys) {
      if (IGNORED_FIELDS.has(key)) continue;
      if (key === 'passwordHash') {
        rows.push({ label: pwLabel, newValue: lang === 'en' ? 'Updated' : 'Diperbarui' });
        continue;
      }
      if (!(key in newObj)) continue;
      const oldFormatted = formatFieldValue(key, oldObj[key], lang, oldObj.currency || groupCurrency, oldObj.currency);
      const newFormatted = formatFieldValue(key, newObj[key], lang, newObj.currency || groupCurrency, newObj.currency);
      if (oldFormatted !== newFormatted) {
        rows.push({
          label: labels[key] || key,
          oldValue: oldFormatted,
          newValue: newFormatted,
        });
      }
    }
    return rows;
  }

  const singleObj = newObj || oldObj;
  if (singleObj) {
    for (const [key, val] of Object.entries(singleObj)) {
      if (IGNORED_FIELDS.has(key)) continue;
      if (key === 'passwordHash') {
        rows.push({ label: pwLabel, singleValue: lang === 'en' ? 'Set' : 'Diatur' });
        continue;
      }
      rows.push({
        label: labels[key] || key,
        singleValue: formatFieldValue(key, val, lang, groupCurrency, singleObj.currency),
      });
    }
  }

  return rows;
}

export function formatAuditEntry(log: AuditLogItem, lang: LocaleLang = 'id', groupCurrency = 'IDR'): FormattedAuditEntry {
  const meta = getActionMeta(log.action, lang);
  const oldObj = safeParseJson(log.oldValues);
  const newObj = safeParseJson(log.newValues);
  const summary = buildSummary(log.action, oldObj, newObj, lang, groupCurrency);
  const changes = buildChanges(oldObj, newObj, lang, groupCurrency);

  return {
    label: meta.label,
    dot: meta.dot,
    summary,
    changes,
  };
}
