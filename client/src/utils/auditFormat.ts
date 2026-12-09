import type { AuditLogItem } from '../types/index.js';
import { formatRupiah, formatDateIndo, formatQuantity } from './format.js';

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
  'verifiedBy',
  'updatedAt',
  'createdAt',
  'calcMode',
  'normalizedDesc',
  'dataStatus',
]);

const FIELD_LABELS: Record<string, string> = {
  name: 'Nama',
  description: 'Uraian',
  budgetLimit: 'Pagu Anggaran',
  budgetAllocation: 'Alokasi Pagu',
  totalPrice: 'Total Harga',
  unitPrice: 'Harga Satuan',
  quantity: 'Jumlah',
  unit: 'Satuan',
  txDate: 'Tanggal',
  type: 'Tipe',
  verificationNote: 'Catatan',
  receiptPath: 'Lampiran Nota',
  rowCount: 'Jumlah Baris',
  email: 'Email',
  userEmail: 'Email',
  systemRole: 'Peran Sistem',
  groupRole: 'Peran Grup',
  isActive: 'Status Akun',
  isArchived: 'Status Grup',
  slug: 'Tautan Grup',
  message: 'Keterangan',
};

const ROLE_LABELS: Record<string, string> = {
  GROUP_MANAGER: 'Ketua / Bendahara',
  EDITOR: 'Staf Pencatat',
  VIEWER: 'Auditor',
  SUPER_ADMIN: 'Admin Utama',
  USER: 'Pengguna Biasa',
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

function formatFieldValue(key: string, val: unknown): string {
  if (val === null || val === undefined || val === '') return '-';

  if (key === 'budgetLimit' || key === 'budgetAllocation' || key === 'totalPrice' || key === 'unitPrice') {
    const num = Number(val);
    return Number.isFinite(num) ? formatRupiah(num) : String(val);
  }

  if (key === 'quantity') {
    const num = Number(val);
    return Number.isFinite(num) ? formatQuantity(num) : String(val);
  }

  if (key === 'txDate') {
    return formatDateIndo(String(val));
  }

  if (key === 'type') {
    if (val === 'EXPENSE') return 'Pengeluaran';
    if (val === 'INCOME') return 'Pemasukan';
  }

  if (key === 'systemRole' || key === 'groupRole') {
    return ROLE_LABELS[String(val)] || String(val);
  }

  if (key === 'isActive') {
    return Number(val) === 1 ? 'Aktif' : 'Nonaktif';
  }

  if (key === 'isArchived') {
    return Number(val) === 1 ? 'Diarsipkan' : 'Aktif';
  }

  if (key === 'rowCount') {
    return `${val} baris`;
  }

  return String(val);
}

function getActionMeta(action: string): { label: string; dot: string } {
  switch (action) {
    case 'CREATE_TRANSACTION':
      return { label: 'Menambah transaksi', dot: 'bg-[#15803D]' };
    case 'UPDATE_TRANSACTION':
      return { label: 'Mengubah transaksi', dot: 'bg-[#1F2937]' };
    case 'DELETE_TRANSACTION':
      return { label: 'Menghapus transaksi', dot: 'bg-[#C92A2A]' };
    case 'VERIFY_DUPLICATE_OK':
      return { label: 'Memverifikasi transaksi sah', dot: 'bg-[#D97706]' };
    case 'UPLOAD_RECEIPT':
      return { label: 'Mengunggah lampiran nota', dot: 'bg-[#15803D]' };
    case 'IMPORT_EXCEL_TRANSACTIONS':
      return { label: 'Mengimpor data Excel', dot: 'bg-[#1F2937]' };
    case 'CREATE_GROUP':
      return { label: 'Membuat grup baru', dot: 'bg-[#15803D]' };
    case 'UPDATE_GROUP':
      return { label: 'Mengubah pengaturan grup', dot: 'bg-[#1F2937]' };
    case 'DELETE_GROUP':
      return { label: 'Menghapus grup', dot: 'bg-[#C92A2A]' };
    case 'CREATE_CATEGORY':
      return { label: 'Menambah kategori', dot: 'bg-[#15803D]' };
    case 'ADD_GROUP_MEMBER':
      return { label: 'Menambah anggota grup', dot: 'bg-[#15803D]' };
    case 'UPDATE_MEMBER_ROLE':
      return { label: 'Mengubah peran anggota', dot: 'bg-[#1F2937]' };
    case 'REMOVE_MEMBER':
      return { label: 'Mengeluarkan anggota', dot: 'bg-[#C92A2A]' };
    case 'CREATE_USER':
      return { label: 'Membuat akun pengguna', dot: 'bg-[#15803D]' };
    case 'UPDATE_USER':
      return { label: 'Memperbarui akun pengguna', dot: 'bg-[#1F2937]' };
    case 'DELETE_USER':
      return { label: 'Menghapus akun pengguna', dot: 'bg-[#C92A2A]' };
    case 'SEED_INITIAL_DATA':
      return { label: 'Inisialisasi data awal', dot: 'bg-[#6B7280]' };
    default:
      return { label: action.replace(/_/g, ' ').toLowerCase(), dot: 'bg-[#6B7280]' };
  }
}

function buildSummary(
  action: string,
  oldObj: Record<string, any> | null,
  newObj: Record<string, any> | null
): string {
  switch (action) {
    case 'CREATE_TRANSACTION': {
      const desc = newObj?.description ? `"${newObj.description}"` : 'transaksi baru';
      const total = newObj?.totalPrice !== undefined ? ` senilai ${formatRupiah(Number(newObj.totalPrice))}` : '';
      return `Menambahkan ${desc}${total}`;
    }
    case 'UPDATE_TRANSACTION': {
      const desc = newObj?.description || oldObj?.description;
      return desc ? `Memperbarui transaksi "${desc}"` : 'Memperbarui data transaksi';
    }
    case 'DELETE_TRANSACTION': {
      const desc = oldObj?.description ? `"${oldObj.description}"` : 'transaksi';
      const total = oldObj?.totalPrice !== undefined ? ` (${formatRupiah(Number(oldObj.totalPrice))})` : '';
      return `Menghapus ${desc}${total}`;
    }
    case 'VERIFY_DUPLICATE_OK': {
      const note = newObj?.verificationNote ? `: "${newObj.verificationNote}"` : '';
      return `Menandai transaksi bukan dobel${note}`;
    }
    case 'UPLOAD_RECEIPT':
      return 'Melampirkan berkas nota transaksi';
    case 'IMPORT_EXCEL_TRANSACTIONS': {
      const count = newObj?.rowCount;
      return count !== undefined ? `Mengimpor ${count} transaksi dari berkas Excel` : 'Mengimpor transaksi dari Excel';
    }
    case 'CREATE_GROUP': {
      const name = newObj?.name ? `"${newObj.name}"` : 'baru';
      const budget =
        newObj?.budgetLimit !== undefined ? ` (Pagu ${formatRupiah(Number(newObj.budgetLimit))})` : '';
      return `Grup ${name} dibuat${budget}`;
    }
    case 'UPDATE_GROUP': {
      if (newObj?.budgetLimit !== undefined && oldObj?.budgetLimit !== newObj.budgetLimit) {
        return `Pagu anggaran diubah menjadi ${formatRupiah(Number(newObj.budgetLimit))}`;
      }
      if (newObj?.name) {
        return `Pengaturan grup "${newObj.name}" diperbarui`;
      }
      return 'Pengaturan grup diperbarui';
    }
    case 'DELETE_GROUP': {
      const name = oldObj?.name ? `"${oldObj.name}"` : 'grup';
      return `Menghapus grup ${name}`;
    }
    case 'CREATE_CATEGORY': {
      const name = newObj?.name ? `"${newObj.name}"` : 'baru';
      return `Menambah kategori ${name}`;
    }
    case 'ADD_GROUP_MEMBER': {
      const email = newObj?.userEmail || 'pengguna';
      const role = newObj?.groupRole ? ` sebagai ${ROLE_LABELS[newObj.groupRole] || newObj.groupRole}` : '';
      return `Menambahkan ${email}${role}`;
    }
    case 'UPDATE_MEMBER_ROLE': {
      const role = newObj?.groupRole ? ROLE_LABELS[newObj.groupRole] || newObj.groupRole : '-';
      return `Peran anggota diubah menjadi ${role}`;
    }
    case 'REMOVE_MEMBER':
      return 'Mengeluarkan anggota dari grup';
    case 'CREATE_USER': {
      const name = newObj?.name || newObj?.email || 'pengguna baru';
      return `Membuat akun untuk ${name}`;
    }
    case 'UPDATE_USER': {
      const name = newObj?.name || oldObj?.name || 'pengguna';
      return `Memperbarui profil/akses ${name}`;
    }
    case 'DELETE_USER': {
      const name = oldObj?.name || oldObj?.email || 'pengguna';
      return `Menghapus akun ${name}`;
    }
    case 'SEED_INITIAL_DATA':
      return newObj?.message || 'Inisialisasi data awal sistem';
    default:
      return 'Aktivitas sistem tercatat';
  }
}

function buildChanges(
  oldObj: Record<string, any> | null,
  newObj: Record<string, any> | null
): AuditChangeRow[] {
  const rows: AuditChangeRow[] = [];

  if (oldObj && newObj) {
    const keys = new Set([...Object.keys(oldObj), ...Object.keys(newObj)]);
    for (const key of keys) {
      if (IGNORED_FIELDS.has(key)) continue;
      if (key === 'passwordHash') {
        rows.push({ label: 'Kata Sandi', newValue: 'Diperbarui' });
        continue;
      }
      if (!(key in newObj)) continue;
      const oldFormatted = formatFieldValue(key, oldObj[key]);
      const newFormatted = formatFieldValue(key, newObj[key]);
      if (oldFormatted !== newFormatted) {
        rows.push({
          label: FIELD_LABELS[key] || key,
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
        rows.push({ label: 'Kata Sandi', singleValue: 'Diatur' });
        continue;
      }
      rows.push({
        label: FIELD_LABELS[key] || key,
        singleValue: formatFieldValue(key, val),
      });
    }
  }

  return rows;
}

export function formatAuditEntry(log: AuditLogItem): FormattedAuditEntry {
  const meta = getActionMeta(log.action);
  const oldObj = safeParseJson(log.oldValues);
  const newObj = safeParseJson(log.newValues);
  const summary = buildSummary(log.action, oldObj, newObj);
  const changes = buildChanges(oldObj, newObj);

  return {
    label: meta.label,
    dot: meta.dot,
    summary,
    changes,
  };
}
