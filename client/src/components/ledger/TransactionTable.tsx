import React, { useState, useMemo, useEffect } from 'react';
import {
  useReactTable,
  getCoreRowModel,
  getSortedRowModel,
  getPaginationRowModel,
  flexRender,
  createColumnHelper,
  type SortingState,
  type PaginationState,
} from '@tanstack/react-table';
import type { Transaction, GroupCategory, GroupRole } from '../../types/index.js';
import { formatRupiah, formatQuantity } from '../../utils/format.js';
import { Badge } from '../ui/Badge.js';
import { Button } from '../ui/Button.js';
import clsx from 'clsx';

export interface TransactionTableProps {
  transactions: Transaction[];
  categories: GroupCategory[];
  userRole: GroupRole;
  isSuperAdmin: boolean;
  onAddTransaction: () => void;
  onEditTransaction: (tx: Transaction) => void;
  onDeleteTransaction: (tx: Transaction) => void;
  onVerifyDuplicate: (tx: Transaction) => void;
  onManageReceipt: (tx: Transaction) => void;
  onExportExcel: () => void;
  onImportExcel: () => void;
  onSmartImport?: () => void;
  onRefresh?: () => void;
  initialFilterStatus?: string;
}

type GroupByMode = 'NONE' | 'CATEGORY' | 'MONTH';

export const TransactionTable: React.FC<TransactionTableProps> = ({
  transactions,
  categories,
  userRole,
  isSuperAdmin,
  onAddTransaction,
  onEditTransaction,
  onDeleteTransaction,
  onVerifyDuplicate,
  onManageReceipt,
  onExportExcel,
  onImportExcel,
  onSmartImport,
  onRefresh,
  initialFilterStatus,
}) => {
  const canManage = userRole === 'GROUP_MANAGER' || isSuperAdmin;
  const canEdit = userRole === 'GROUP_MANAGER' || userRole === 'EDITOR' || isSuperAdmin;

  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [selectedStatus, setSelectedStatus] = useState<string>(initialFilterStatus || 'ALL');
  const [selectedType, setSelectedType] = useState<string>('ALL');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [groupBy, setGroupBy] = useState<GroupByMode>('NONE');
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});
  const [sorting, setSorting] = useState<SortingState>([{ id: 'txDate', desc: true }]);
  const [pagination, setPagination] = useState<PaginationState>({
    pageIndex: 0,
    pageSize: 25,
  });

  useEffect(() => {
    setPagination((prev) => ({ ...prev, pageIndex: 0 }));
  }, [search, selectedCategory, selectedStatus, selectedType, startDate, endDate]);

  const filteredData = useMemo(() => {
    return transactions.filter((tx) => {
      if (search.trim()) {
        const kw = search.toLowerCase();
        const descMatch = tx.description.toLowerCase().includes(kw);
        const catMatch = tx.categoryName?.toLowerCase().includes(kw) || false;
        const noteMatch = tx.verificationNote?.toLowerCase().includes(kw) || false;
        const creatorMatch = tx.creatorName?.toLowerCase().includes(kw) || false;
        if (!descMatch && !catMatch && !noteMatch && !creatorMatch) return false;
      }

      if (selectedCategory !== 'ALL') {
        if (selectedCategory === 'UNCATEGORIZED') {
          if (tx.categoryId) return false;
        } else {
          if (tx.categoryId !== selectedCategory) return false;
        }
      }

      if (selectedStatus !== 'ALL') {
        if (selectedStatus === 'ANOMALIES') {
          if (tx.dataStatus !== 'POTENTIAL_DUPLICATE' && tx.dataStatus !== 'INCOMPLETE') return false;
        } else if (tx.dataStatus !== selectedStatus) {
          return false;
        }
      }

      if (selectedType !== 'ALL' && tx.type !== selectedType) {
        return false;
      }

      if (startDate && tx.txDate < startDate) return false;
      if (endDate && tx.txDate > endDate) return false;

      return true;
    });
  }, [transactions, search, selectedCategory, selectedStatus, selectedType, startDate, endDate]);

  const telemetry = useMemo(() => {
    let expenseTotal = 0;
    let expenseCount = 0;
    let incomeTotal = 0;
    let incomeCount = 0;
    let receiptCount = 0;

    for (const tx of filteredData) {
      if (tx.type === 'INCOME') {
        incomeTotal += tx.totalPrice;
        incomeCount += 1;
      } else {
        expenseTotal += tx.totalPrice;
        expenseCount += 1;
      }
      if (tx.receiptPath) receiptCount += 1;
    }

    return {
      expenseTotal,
      expenseCount,
      incomeTotal,
      incomeCount,
      receiptCount,
    };
  }, [filteredData]);

  const anomalyCount = transactions.filter(
    (t) => t.dataStatus === 'POTENTIAL_DUPLICATE' || t.dataStatus === 'INCOMPLETE'
  ).length;

  const hasActiveFilter =
    Boolean(search) ||
    selectedCategory !== 'ALL' ||
    selectedStatus !== 'ALL' ||
    selectedType !== 'ALL' ||
    Boolean(startDate) ||
    Boolean(endDate);

  const resetFilters = () => {
    setSearch('');
    setSelectedCategory('ALL');
    setSelectedStatus('ALL');
    setSelectedType('ALL');
    setStartDate('');
    setEndDate('');
  };

  const columnHelper = createColumnHelper<Transaction>();

  const columns = useMemo(
    () => [
      columnHelper.display({
        id: 'rowNumber',
        header: () => <span className="w-7 text-center block">#</span>,
        cell: (info) => (
          <span className="text-[#6B7280] tabular-data text-xs text-center block w-7">
            {pagination.pageIndex * pagination.pageSize + info.row.index + 1}
          </span>
        ),
      }),
      columnHelper.accessor('txDate', {
        header: 'Tanggal',
        cell: (info) => (
          <div className="tabular-data text-xs text-[#374151] whitespace-nowrap">
            {info.getValue()}
          </div>
        ),
      }),
      columnHelper.accessor('type', {
        header: 'Tipe',
        cell: (info) => {
          const type = info.getValue();
          return type === 'INCOME' ? (
            <span className="text-xs font-medium text-[#15803D] whitespace-nowrap">Masuk</span>
          ) : (
            <span className="text-xs text-[#4B5563] whitespace-nowrap">Keluar</span>
          );
        },
      }),
      columnHelper.accessor('description', {
        header: 'Uraian / Deskripsi',
        cell: (info) => {
          const tx = info.row.original;
          return (
            <div className="max-w-xs md:max-w-sm truncate">
              <span className="text-xs font-medium text-[#111827] truncate" title={info.getValue()}>
                {info.getValue()}
              </span>
              {tx.verificationNote && (
                <span
                  className="text-[11px] text-[#6B7280] ml-2 truncate"
                  title={tx.verificationNote}
                >
                  &mdash; {tx.verificationNote}
                </span>
              )}
            </div>
          );
        },
      }),
      columnHelper.accessor('categoryName', {
        header: 'Kategori',
        cell: (info) => {
          const val = info.getValue();
          return val ? (
            <span className="text-xs text-[#374151] whitespace-nowrap">{val}</span>
          ) : (
            <span className="text-[11px] italic text-[#B45309] whitespace-nowrap">
              Belum Dikategorikan
            </span>
          );
        },
      }),
      columnHelper.accessor('quantity', {
        header: () => <span className="text-right block">Qty</span>,
        cell: (info) => (
          <div className="text-right tabular-data text-xs text-[#374151]">
            {formatQuantity(info.getValue())}
          </div>
        ),
      }),
      columnHelper.accessor('unit', {
        header: 'Satuan',
        cell: (info) => (
          <span className="text-xs text-[#4B5563] whitespace-nowrap">
            {info.getValue()}
          </span>
        ),
      }),
      columnHelper.accessor('unitPrice', {
        header: () => <span className="text-right block">Harga Satuan</span>,
        cell: (info) => (
          <div className="text-right tabular-data text-xs text-[#4B5563]">
            {formatRupiah(info.getValue())}
          </div>
        ),
      }),
      columnHelper.accessor('totalPrice', {
        header: () => <span className="text-right block">Total</span>,
        cell: (info) => {
          const tx = info.row.original;
          return (
            <div
              className={clsx(
                'text-right tabular-data text-xs font-semibold',
                tx.type === 'INCOME' ? 'text-[#15803D]' : 'text-[#111827]'
              )}
            >
              {formatRupiah(info.getValue())}
            </div>
          );
        },
      }),
      columnHelper.accessor('dataStatus', {
        header: 'Status',
        cell: (info) => <Badge status={info.getValue()} />,
      }),
      columnHelper.accessor('creatorName', {
        header: 'Input Oleh',
        cell: (info) => (
          <span className="text-xs text-[#6B7280] whitespace-nowrap">
            {info.getValue() || '-'}
          </span>
        ),
      }),
      columnHelper.display({
        id: 'receipt',
        header: 'Nota',
        cell: (info) => {
          const tx = info.row.original;
          const hasReceipt = !!tx.receiptPath;
          return (
            <button
              type="button"
              onClick={() => onManageReceipt(tx)}
              className={clsx(
                'w-6 h-6 rounded-[3px] flex items-center justify-center transition-colors text-[11px] border',
                hasReceipt
                  ? 'bg-emerald-50 text-[#15803D] border-emerald-200 hover:bg-emerald-100'
                  : 'bg-white text-[#9CA3AF] border-[#DFE3E8] hover:text-[#111827] hover:bg-[#F7F8FA]'
              )}
              title={hasReceipt ? 'Lihat Nota Terlampir' : 'Unggah Nota'}
            >
              <i className={hasReceipt ? 'fa-solid fa-paperclip' : 'fa-regular fa-file'} />
            </button>
          );
        },
      }),
      columnHelper.display({
        id: 'actions',
        header: () => <span className="text-right block">Aksi</span>,
        cell: (info) => {
          const tx = info.row.original;
          return (
            <div className="flex items-center justify-end gap-1">
              {tx.dataStatus === 'POTENTIAL_DUPLICATE' && canManage && (
                <button
                  type="button"
                  onClick={() => onVerifyDuplicate(tx)}
                  aria-label="Bukan Dobel"
                  title="Konfirmasi bukan transaksi dobel"
                  className="h-6 px-2 text-[11px] font-medium text-[#B45309] bg-amber-50 hover:bg-amber-100 border border-amber-300 rounded-[3px] transition-colors inline-flex items-center gap-1"
                >
                  <i className="fa-solid fa-check text-[10px]" />
                  <span>Bukan Dobel</span>
                </button>
              )}

              {canEdit && (
                <button
                  type="button"
                  onClick={() => onEditTransaction(tx)}
                  className="w-6 h-6 rounded-[3px] text-[#6B7280] hover:text-[#111827] hover:bg-[#ECEEF2] transition-colors flex items-center justify-center"
                  title="Ubah Transaksi"
                >
                  <i className="fa-solid fa-pen text-[11px]" />
                </button>
              )}

              {canEdit && (
                <button
                  type="button"
                  onClick={() => onDeleteTransaction(tx)}
                  className="w-6 h-6 rounded-[3px] text-[#9CA3AF] hover:text-[#C92A2A] hover:bg-rose-50 transition-colors flex items-center justify-center"
                  title="Hapus Transaksi"
                >
                  <i className="fa-regular fa-trash-can text-[11px]" />
                </button>
              )}
            </div>
          );
        },
      }),
    ],
    [
      canManage,
      canEdit,
      pagination.pageIndex,
      pagination.pageSize,
      onEditTransaction,
      onDeleteTransaction,
      onVerifyDuplicate,
      onManageReceipt,
    ]
  );

  const table = useReactTable({
    data: filteredData,
    columns,
    state: { sorting, pagination },
    onSortingChange: setSorting,
    onPaginationChange: setPagination,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
  });

  const groupedSections = useMemo(() => {
    if (groupBy === 'NONE') return [];
    const map = new Map<
      string,
      {
        key: string;
        label: string;
        rows: ReturnType<typeof table.getRowModel>['rows'];
        totalExpense: number;
        totalIncome: number;
      }
    >();
    const allSortedRows = table.getSortedRowModel().rows;
    for (const row of allSortedRows) {
      const tx = row.original;
      const key =
        groupBy === 'CATEGORY'
          ? tx.categoryName || 'Belum Dikategorikan'
          : tx.txDate.slice(0, 7);
      if (!map.has(key)) {
        map.set(key, { key, label: key, rows: [], totalExpense: 0, totalIncome: 0 });
      }
      const bucket = map.get(key)!;
      bucket.rows.push(row);
      if (tx.type === 'INCOME') bucket.totalIncome += tx.totalPrice;
      else bucket.totalExpense += tx.totalPrice;
    }
    return Array.from(map.values());
  }, [groupBy, table.getSortedRowModel().rows]);

  const toggleGroupExpand = (key: string) => {
    setCollapsedGroups((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  return (
    <div className="flex flex-col">
      {/* Top Control & Filter Strip */}
      <div className="bg-[#F7F8FA] border-b border-[#DFE3E8] px-3 sm:px-4 py-2 flex flex-wrap items-center justify-between gap-2">
        {/* Left: Search & Facet Filters */}
        <div className="flex flex-wrap items-center gap-1.5">
          <div className="relative w-full sm:w-56">
            <div className="absolute inset-y-0 left-0 pl-2.5 flex items-center pointer-events-none text-[#6B7280]">
              <i className="fa-solid fa-magnifying-glass text-[11px]" />
            </div>
            <input
              type="text"
              placeholder="Cari uraian, kategori, catatan..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full h-7 pl-7 pr-6 rounded-[3px] border border-[#C4CBD4] bg-white text-xs text-[#111827] placeholder:text-[#9CA3AF] focus:outline-none focus:border-[#1F2937]"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                className="absolute inset-y-0 right-0 pr-2 flex items-center text-[#9CA3AF] hover:text-[#111827]"
                aria-label="Hapus pencarian"
              >
                <i className="fa-solid fa-xmark text-[11px]" />
              </button>
            )}
          </div>

          <div className="inline-flex items-center h-7 px-2 rounded-[3px] bg-white border border-[#C4CBD4] text-xs gap-1">
            <span className="text-[10px] font-semibold uppercase tracking-wide text-[#6B7280]">Tipe:</span>
            <select
              value={selectedType}
              onChange={(e) => setSelectedType(e.target.value)}
              className="bg-transparent text-xs font-medium text-[#111827] focus:outline-none cursor-pointer"
              aria-label="Filter Tipe"
            >
              <option value="ALL">Semua</option>
              <option value="EXPENSE">Pengeluaran</option>
              <option value="INCOME">Pemasukan</option>
            </select>
          </div>

          <div className="inline-flex items-center h-7 px-2 rounded-[3px] bg-white border border-[#C4CBD4] text-xs gap-1">
            <span className="text-[10px] font-semibold uppercase tracking-wide text-[#6B7280]">Kategori:</span>
            <select
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              className="bg-transparent text-xs font-medium text-[#111827] focus:outline-none cursor-pointer max-w-[130px]"
              aria-label="Filter Kategori"
            >
              <option value="ALL">Semua</option>
              <option value="UNCATEGORIZED">Tanpa Kategori</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div className="inline-flex items-center h-7 px-2 rounded-[3px] bg-white border border-[#C4CBD4] text-xs gap-1">
            <span className="text-[10px] font-semibold uppercase tracking-wide text-[#6B7280]">Status:</span>
            <select
              value={selectedStatus}
              onChange={(e) => setSelectedStatus(e.target.value)}
              className="bg-transparent text-xs font-medium text-[#111827] focus:outline-none cursor-pointer"
              aria-label="Filter Status"
            >
              <option value="ALL">Semua</option>
              <option value="ANOMALIES">Perlu Cek ({anomalyCount})</option>
              <option value="OK">OK</option>
              <option value="POTENTIAL_DUPLICATE">Mungkin Dobel</option>
              <option value="INCOMPLETE">Belum Lengkap</option>
              <option value="VERIFIED_DUPLICATE_OK">Verified OK</option>
            </select>
          </div>

          <div className="inline-flex items-center h-7 px-2 rounded-[3px] bg-white border border-[#C4CBD4] text-xs gap-1">
            <span className="text-[10px] font-semibold uppercase tracking-wide text-[#6B7280]">Periode:</span>
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="bg-transparent text-xs tabular-data text-[#111827] focus:outline-none w-[106px]"
              aria-label="Tanggal Mulai"
            />
            <span className="text-[#9CA3AF]">&ndash;</span>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="bg-transparent text-xs tabular-data text-[#111827] focus:outline-none w-[106px]"
              aria-label="Tanggal Akhir"
            />
          </div>

          {hasActiveFilter && (
            <button
              type="button"
              onClick={resetFilters}
              className="h-7 px-2 text-xs font-medium text-[#4B5563] hover:text-[#111827] hover:bg-[#ECEEF2] rounded-[3px] inline-flex items-center gap-1 transition-colors"
            >
              <i className="fa-solid fa-rotate-left text-[10px]" />
              <span>Reset</span>
            </button>
          )}
        </div>

        {/* Right: Grouping, Export/Import & Primary Action */}
        <div className="flex items-center flex-wrap gap-1.5">
          <div className="inline-flex items-center h-7 px-2 rounded-[3px] border border-[#C4CBD4] bg-white text-xs text-[#374151] gap-1.5">
            <i className="fa-solid fa-layer-group text-[10px] text-[#6B7280]" />
            <select
              value={groupBy}
              onChange={(e) => setGroupBy(e.target.value as GroupByMode)}
              className="bg-transparent text-xs font-medium text-[#111827] focus:outline-none cursor-pointer"
              aria-label="Kelompokkan Baris"
            >
              <option value="NONE">Tanpa Grup</option>
              <option value="CATEGORY">Grup: Kategori</option>
              <option value="MONTH">Grup: Bulan</option>
            </select>
          </div>

          <Button
            variant="ghost"
            size="sm"
            onClick={onExportExcel}
            icon="fa-solid fa-file-excel"
          >
            Unduh Excel (.xlsx)
          </Button>

          {canEdit && (
            <Button
              variant="ghost"
              size="sm"
              onClick={onImportExcel}
              icon="fa-solid fa-file-import"
            >
              Impor Excel
            </Button>
          )}

          {canEdit && onSmartImport && (
            <Button
              variant="ghost"
              size="sm"
              onClick={onSmartImport}
              icon="fa-solid fa-receipt"
            >
              Pindai Faktur
            </Button>
          )}

          {canEdit && (
            <Button
              variant="primary"
              size="sm"
              onClick={onAddTransaction}
              icon="fa-solid fa-plus"
            >
              Tambah Transaksi
            </Button>
          )}
        </div>
      </div>

      {/* Main Recessed Workspace Canvas */}
      <div className="bg-[#F4F5F7] p-3 sm:p-4 space-y-3 min-h-[calc(100vh-88px)]">
        {/* Row 1: 4-Column Ledger Telemetry Tiles */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="bg-white border border-[#DFE3E8] rounded-[4px] px-4 py-3">
            <span className="label-sm">TRANSAKSI TAMPIL</span>
            <div className="text-lg sm:text-xl font-semibold tabular-data text-[#111827] mt-1">
              {filteredData.length}
            </div>
            <div className="text-[11px] text-[#6B7280] tabular-data mt-0.5">
              dari {transactions.length} total baris
            </div>
          </div>

          <div className="bg-white border border-[#DFE3E8] rounded-[4px] px-4 py-3">
            <span className="label-sm">BELANJA (FILTER)</span>
            <div className="text-lg sm:text-xl font-semibold tabular-data text-[#111827] mt-1">
              {formatRupiah(telemetry.expenseTotal)}
            </div>
            <div className="text-[11px] text-[#6B7280] tabular-data mt-0.5">
              {telemetry.expenseCount} transaksi keluar
            </div>
          </div>

          <div className="bg-white border border-[#DFE3E8] rounded-[4px] px-4 py-3">
            <span className="label-sm">PEMASUKAN (FILTER)</span>
            <div className="text-lg sm:text-xl font-semibold tabular-data text-[#15803D] mt-1">
              {formatRupiah(telemetry.incomeTotal)}
            </div>
            <div className="text-[11px] text-[#6B7280] tabular-data mt-0.5">
              {telemetry.incomeCount} transaksi masuk
            </div>
          </div>

          <div
            onClick={
              anomalyCount > 0
                ? () => setSelectedStatus(selectedStatus === 'ANOMALIES' ? 'ALL' : 'ANOMALIES')
                : undefined
            }
            className={clsx(
              'bg-white border rounded-[4px] px-4 py-3 transition-colors',
              anomalyCount > 0
                ? selectedStatus === 'ANOMALIES'
                  ? 'border-amber-400 bg-[#FFFBEB] cursor-pointer'
                  : 'border-amber-300 bg-[#FFFBEB]/40 hover:bg-[#FFFBEB] cursor-pointer'
                : 'border-[#DFE3E8]'
            )}
          >
            <span className="label-sm">KONTROL &amp; NOTA</span>
            <div className="mt-1 flex items-center gap-1.5 text-base sm:text-lg font-semibold">
              {anomalyCount > 0 ? (
                <span className="inline-flex items-center gap-1.5 text-[#B45309] tabular-data">
                  <span className="w-2 h-2 rounded-full bg-[#D97706] shrink-0" />
                  <span>{anomalyCount} Perlu Cek</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 text-[#15803D]">
                  <span className="w-2 h-2 rounded-full bg-[#15803D] shrink-0" />
                  <span>Semua Bersih</span>
                </span>
              )}
            </div>
            <div className="text-[11px] text-[#6B7280] tabular-data mt-0.5">
              Bukti nota: {telemetry.receiptCount}/{filteredData.length} baris
            </div>
          </div>
        </div>

        {/* Row 2: White Bordered Ledger Data Panel */}
        <div className="bg-white border border-[#DFE3E8] rounded-[4px] overflow-hidden">
          <div className="px-4 py-2.5 border-b border-[#DFE3E8] bg-white flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <h2 className="text-xs font-semibold uppercase tracking-[0.04em] text-[#374151]">
                Daftar Transaksi
              </h2>
              {groupBy !== 'NONE' && (
                <span className="text-[11px] text-[#6B7280] px-1.5 py-0.5 bg-[#F7F8FA] border border-[#DFE3E8] rounded-[3px]">
                  {groupBy === 'CATEGORY' ? 'Dikelompokkan per Kategori' : 'Dikelompokkan per Bulan'}
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              {onRefresh && (
                <button
                  type="button"
                  onClick={onRefresh}
                  className="h-6 px-2 text-[11px] text-[#4B5563] hover:text-[#111827] hover:bg-[#ECEEF2] rounded-[3px] inline-flex items-center gap-1 transition-colors"
                  title="Segarkan Data"
                  aria-label="Segarkan Data"
                >
                  <i className="fa-solid fa-arrows-rotate text-[10px]" />
                  <span className="hidden sm:inline">Segarkan</span>
                </button>
              )}
            </div>
          </div>

          <div className="overflow-x-auto bg-white">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                {table.getHeaderGroups().map((headerGroup) => (
                  <tr
                    key={headerGroup.id}
                    className="h-8 bg-[#F3F4F6] border-b border-[#DFE3E8]"
                  >
                    {headerGroup.headers.map((header) => (
                      <th
                        key={header.id}
                        className="px-2.5 text-[11px] font-semibold text-[#4B5563] border-r border-[#E5E7EB]/80 last:border-r-0 cursor-pointer select-none whitespace-nowrap hover:bg-[#ECEEF2]/70 transition-colors"
                        onClick={header.column.getToggleSortingHandler()}
                      >
                        <div className="flex items-center gap-1">
                          {flexRender(header.column.columnDef.header, header.getContext())}
                          {{
                            asc: <i className="fa-solid fa-arrow-up text-[9px] text-[#111827]" />,
                            desc: <i className="fa-solid fa-arrow-down text-[9px] text-[#111827]" />,
                          }[header.column.getIsSorted() as string] ?? null}
                        </div>
                      </th>
                    ))}
                  </tr>
                ))}
              </thead>
              <tbody>
                {groupBy === 'NONE' ? (
                  table.getRowModel().rows.length > 0 ? (
                    table.getRowModel().rows.map((row) => {
                      const tx = row.original;
                      const isDuplicate = tx.dataStatus === 'POTENTIAL_DUPLICATE';
                      const isIncomplete = tx.dataStatus === 'INCOMPLETE';

                      return (
                        <tr
                          key={row.id}
                          className={clsx(
                            'h-[34px] border-b border-[#ECEFF2] hover:bg-[#F7F8FA] transition-colors',
                            isDuplicate && 'bg-[#FFFBEB]/40 border-l-2 border-l-[#B45309]',
                            isIncomplete && 'bg-[#FEF2F2]/40 border-l-2 border-l-[#C92A2A]'
                          )}
                        >
                          {row.getVisibleCells().map((cell) => (
                            <td key={cell.id} className="px-2.5 py-1 whitespace-nowrap">
                              {flexRender(cell.column.columnDef.cell, cell.getContext())}
                            </td>
                          ))}
                        </tr>
                      );
                    })
                  ) : (
                    <tr>
                      <td colSpan={columns.length} className="py-12 text-center text-[#6B7280] text-xs">
                        Tidak ada transaksi yang cocok dengan filter.
                      </td>
                    </tr>
                  )
                ) : groupedSections.length > 0 ? (
                  groupedSections.map((group) => {
                    const isCollapsed = !!collapsedGroups[group.key];
                    return (
                      <React.Fragment key={group.key}>
                        <tr
                          onClick={() => toggleGroupExpand(group.key)}
                          className="h-8 bg-[#F7F8FA] border-b border-[#DFE3E8] cursor-pointer hover:bg-[#ECEEF2]/70 transition-colors"
                        >
                          <td colSpan={8} className="px-2.5 font-semibold text-[#111827] text-xs">
                            <div className="flex items-center gap-2">
                              <i
                                className={clsx(
                                  'fa-solid text-[10px] text-[#4B5563] w-3',
                                  isCollapsed ? 'fa-chevron-right' : 'fa-chevron-down'
                                )}
                              />
                              <span>{group.label}</span>
                              <span className="text-[11px] font-normal text-[#6B7280] tabular-data">
                                ({group.rows.length})
                              </span>
                            </div>
                          </td>
                          <td className="px-2.5 text-right font-semibold text-[#111827] tabular-data text-xs whitespace-nowrap">
                            {formatRupiah(group.totalExpense)}
                          </td>
                          <td colSpan={columns.length - 9} className="px-2.5 text-xs text-[#6B7280]">
                            {group.totalIncome > 0 && (
                              <span className="text-[#15803D] tabular-data">
                                +{formatRupiah(group.totalIncome)}
                              </span>
                            )}
                          </td>
                        </tr>
                        {!isCollapsed &&
                          group.rows.map((row) => {
                            const tx = row.original;
                            const isDuplicate = tx.dataStatus === 'POTENTIAL_DUPLICATE';
                            const isIncomplete = tx.dataStatus === 'INCOMPLETE';

                            return (
                              <tr
                                key={row.id}
                                className={clsx(
                                  'h-[34px] border-b border-[#ECEFF2] hover:bg-[#F7F8FA] transition-colors',
                                  isDuplicate && 'bg-[#FFFBEB]/40 border-l-2 border-l-[#B45309]',
                                  isIncomplete && 'bg-[#FEF2F2]/40 border-l-2 border-l-[#C92A2A]'
                                )}
                              >
                                {row.getVisibleCells().map((cell) => (
                                  <td key={cell.id} className="px-2.5 py-1 whitespace-nowrap">
                                    {flexRender(cell.column.columnDef.cell, cell.getContext())}
                                  </td>
                                ))}
                              </tr>
                            );
                          })}
                      </React.Fragment>
                    );
                  })
                ) : (
                  <tr>
                    <td colSpan={columns.length} className="py-12 text-center text-[#6B7280] text-xs">
                      Tidak ada transaksi yang cocok dengan filter.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {/* Flush Pagination Bar inside Panel */}
          {groupBy === 'NONE' && (
            <div className="bg-[#F7F8FA] border-t border-[#DFE3E8] px-4 py-2 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-[#4B5563]">
              <div className="flex items-center gap-2 flex-wrap">
                <span>Tampilkan:</span>
                <select
                  value={table.getState().pagination.pageSize}
                  onChange={(e) => {
                    table.setPageSize(Number(e.target.value));
                  }}
                  className="h-7 px-2 bg-white border border-[#C4CBD4] rounded-[3px] text-[#111827] font-medium focus:outline-none focus:border-[#1F2937]"
                >
                  {[25, 50, 100].map((size) => (
                    <option key={size} value={size}>
                      {size} baris
                    </option>
                  ))}
                  <option value={Math.max(filteredData.length, 1000)}>Semua</option>
                </select>
                <span className="text-[#DFE3E8]">|</span>
                <span className="tabular-data text-[#374151]">
                  {filteredData.length === 0
                    ? '0 transaksi'
                    : `${table.getState().pagination.pageIndex * table.getState().pagination.pageSize + 1} - ${Math.min(
                        (table.getState().pagination.pageIndex + 1) * table.getState().pagination.pageSize,
                        filteredData.length
                      )} dari ${filteredData.length} transaksi`}
                </span>
              </div>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => table.setPageIndex(0)}
                  disabled={!table.getCanPreviousPage()}
                  className="h-7 w-7 rounded-[3px] bg-white border border-[#C4CBD4] flex items-center justify-center disabled:opacity-40 disabled:cursor-not-allowed hover:bg-[#ECEEF2] transition-colors"
                  title="Halaman Pertama"
                  aria-label="Halaman Pertama"
                >
                  <i className="fa-solid fa-angles-left text-[10px]" />
                </button>
                <button
                  type="button"
                  onClick={() => table.previousPage()}
                  disabled={!table.getCanPreviousPage()}
                  className="h-7 w-7 rounded-[3px] bg-white border border-[#C4CBD4] flex items-center justify-center disabled:opacity-40 disabled:cursor-not-allowed hover:bg-[#ECEEF2] transition-colors"
                  title="Sebelumnya"
                  aria-label="Sebelumnya"
                >
                  <i className="fa-solid fa-angle-left text-[10px]" />
                </button>

                <span className="px-2 tabular-data text-[#374151]">
                  Hal <strong>{table.getPageCount() === 0 ? 0 : table.getState().pagination.pageIndex + 1}</strong> /{' '}
                  <strong>{table.getPageCount()}</strong>
                </span>

                <button
                  type="button"
                  onClick={() => table.nextPage()}
                  disabled={!table.getCanNextPage()}
                  className="h-7 w-7 rounded-[3px] bg-white border border-[#C4CBD4] flex items-center justify-center disabled:opacity-40 disabled:cursor-not-allowed hover:bg-[#ECEEF2] transition-colors"
                  title="Selanjutnya"
                  aria-label="Selanjutnya"
                >
                  <i className="fa-solid fa-angle-right text-[10px]" />
                </button>
                <button
                  type="button"
                  onClick={() => table.setPageIndex(table.getPageCount() - 1)}
                  disabled={!table.getCanNextPage()}
                  className="h-7 w-7 rounded-[3px] bg-white border border-[#C4CBD4] flex items-center justify-center disabled:opacity-40 disabled:cursor-not-allowed hover:bg-[#ECEEF2] transition-colors"
                  title="Halaman Terakhir"
                  aria-label="Halaman Terakhir"
                >
                  <i className="fa-solid fa-angles-right text-[10px]" />
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
