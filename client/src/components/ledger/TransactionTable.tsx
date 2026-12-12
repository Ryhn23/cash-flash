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
import type {
  Transaction,
  GroupCategory,
  GroupProgram,
  FundingSource,
  CashAccount,
  GroupRole,
} from '../../types/index.js';
import { formatCurrency, formatExchangeRate, formatQuantity } from '../../utils/format.js';
import { Badge } from '../ui/Badge.js';
import { Button } from '../ui/Button.js';
import { useTranslation } from '../../i18n/index.js';
import clsx from 'clsx';

export interface TransactionTableProps {
  transactions: Transaction[];
  categories: GroupCategory[];
  programs?: GroupProgram[];
  fundingSources?: FundingSource[];
  accounts?: CashAccount[];
  currency?: string;
  closedPeriodsSet?: Set<string>;
  userRole: GroupRole;
  isSuperAdmin: boolean;
  onAddTransaction: () => void;
  onEditTransaction: (tx: Transaction) => void;
  onDeleteTransaction: (tx: Transaction) => void;
  onVerifyDuplicate: (tx: Transaction) => void;
  onApproveTransaction?: (tx: Transaction) => void;
  onRejectTransaction?: (tx: Transaction) => void;
  onManageReceipt: (tx: Transaction) => void;
  onExportExcel: () => void;
  onImportExcel: () => void;
  onSmartImport?: () => void;
  onRefresh?: () => void;
  initialFilterStatus?: string;
  groupType?: 'MAIN' | 'SUB';
  isSubGroup?: boolean;
}

type GroupByMode = 'NONE' | 'PROGRAM' | 'CATEGORY' | 'MONTH';

export const TransactionTable: React.FC<TransactionTableProps> = ({
  transactions,
  categories,
  programs = [],
  fundingSources = [],
  accounts = [],
  currency = 'IDR',
  closedPeriodsSet,
  userRole,
  isSuperAdmin,
  onAddTransaction,
  onEditTransaction,
  onDeleteTransaction,
  onVerifyDuplicate,
  onApproveTransaction,
  onRejectTransaction,
  onManageReceipt,
  onExportExcel,
  onImportExcel,
  onSmartImport,
  onRefresh,
  initialFilterStatus,
  groupType,
  isSubGroup = false,
}) => {
  const canManage = userRole === 'GROUP_MANAGER' || isSuperAdmin;
  const canEdit = userRole === 'GROUP_MANAGER' || userRole === 'EDITOR' || isSuperAdmin;
  const { t, lang } = useTranslation();

  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [selectedProgram, setSelectedProgram] = useState<string>('ALL');
  const [selectedFundingSource, setSelectedFundingSource] = useState<string>('ALL');
  const [selectedAccount, setSelectedAccount] = useState<string>('ALL');
  const [selectedStatus, setSelectedStatus] = useState<string>(initialFilterStatus || 'ALL');
  const [selectedApproval, setSelectedApproval] = useState<string>('ALL');
  const [selectedType, setSelectedType] = useState<string>('ALL');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [groupBy, setGroupBy] = useState<GroupByMode>('NONE');
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});
  const [showMobileFilters, setShowMobileFilters] = useState(false);
  const [sorting, setSorting] = useState<SortingState>([{ id: 'txDate', desc: true }]);
  const [pagination, setPagination] = useState<PaginationState>({
    pageIndex: 0,
    pageSize: 25,
  });

  useEffect(() => {
    setPagination((prev) => ({ ...prev, pageIndex: 0 }));
  }, [search, selectedCategory, selectedProgram, selectedFundingSource, selectedAccount, selectedStatus, selectedApproval, selectedType, startDate, endDate]);

  const filteredData = useMemo(() => {
    return transactions.filter((tx) => {
      if (search.trim()) {
        const kw = search.toLowerCase();
        const descMatch = tx.description.toLowerCase().includes(kw);
        const catMatch = tx.categoryName?.toLowerCase().includes(kw) || false;
        const progMatch = tx.programName?.toLowerCase().includes(kw) || false;
        const fundMatch = tx.fundingSourceName?.toLowerCase().includes(kw) || false;
        const noteMatch = tx.verificationNote?.toLowerCase().includes(kw) || false;
        const creatorMatch = tx.creatorName?.toLowerCase().includes(kw) || false;
        if (!descMatch && !catMatch && !progMatch && !fundMatch && !noteMatch && !creatorMatch) return false;
      }

      if (selectedCategory !== 'ALL') {
        if (selectedCategory === 'UNCATEGORIZED') {
          if (tx.categoryId) return false;
        } else {
          if (tx.categoryId !== selectedCategory) return false;
        }
      }

      if (selectedProgram !== 'ALL') {
        if (selectedProgram === 'UNASSIGNED') {
          if (tx.programId) return false;
        } else {
          if (tx.programId !== selectedProgram) return false;
        }
      }

      if (selectedFundingSource !== 'ALL') {
        if (selectedFundingSource === 'UNASSIGNED') {
          if (tx.fundingSourceId) return false;
        } else {
          if (tx.fundingSourceId !== selectedFundingSource) return false;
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

      if (selectedAccount !== 'ALL') {
        if (tx.accountId !== selectedAccount && tx.transferAccountId !== selectedAccount) {
          return false;
        }
      }

      if (selectedApproval !== 'ALL') {
        if ((tx.approvalStatus || 'APPROVED') !== selectedApproval) {
          return false;
        }
      }

      if (startDate && tx.txDate < startDate) return false;
      if (endDate && tx.txDate > endDate) return false;

      return true;
    });
  }, [transactions, search, selectedCategory, selectedProgram, selectedFundingSource, selectedAccount, selectedStatus, selectedApproval, selectedType, startDate, endDate]);

  const telemetry = useMemo(() => {
    let expenseTotal = 0;
    let expenseCount = 0;
    let incomeTotal = 0;
    let incomeCount = 0;
    let receiptCount = 0;

    for (const tx of filteredData) {
      if (tx.approvalStatus === 'REJECTED') continue;
      if (tx.type === 'INCOME') {
        incomeTotal += tx.totalPrice;
        incomeCount += 1;
      } else if (tx.type === 'EXPENSE') {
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
    selectedProgram !== 'ALL' ||
    selectedFundingSource !== 'ALL' ||
    selectedAccount !== 'ALL' ||
    selectedStatus !== 'ALL' ||
    selectedApproval !== 'ALL' ||
    selectedType !== 'ALL' ||
    Boolean(startDate) ||
    Boolean(endDate);

  const resetFilters = () => {
    setSearch('');
    setSelectedCategory('ALL');
    setSelectedProgram('ALL');
    setSelectedFundingSource('ALL');
    setSelectedAccount('ALL');
    setSelectedStatus('ALL');
    setSelectedApproval('ALL');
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
        header: t('ledger.colDate'),
        cell: (info) => (
          <div className="tabular-data text-xs text-[#374151] whitespace-nowrap">
            {info.getValue()}
          </div>
        ),
      }),
      columnHelper.accessor('type', {
        header: t('ledger.colType'),
        cell: (info) => {
          const type = info.getValue();
          if (type === 'INCOME') {
            return <span className="text-xs font-medium text-[#111827] whitespace-nowrap">{t('ledger.typeInShort')}</span>;
          }
          if (type === 'TRANSFER') {
            return <span className="text-xs font-medium text-[#4B5563] whitespace-nowrap">{t('accounts.typeTransfer')}</span>;
          }
          return (
            <span className="text-xs text-[#4B5563] whitespace-nowrap">
              {t('ledger.typeOutShort')}
              {info.row.original.expenseKind === 'DEBT_SETTLEMENT' && (
                <span className="ml-1 text-[10px] font-medium text-[#111827] border border-[#C4CBD4] rounded-[2px] px-1 py-0.2">
                  {t('ledger.settlementBadge')}
                </span>
              )}
            </span>
          );
        },
      }),
      columnHelper.accessor('description', {
        header: t('ledger.colDesc'),
        cell: (info) => {
          const tx = info.row.original;
          return (
            <div className="max-w-xs md:max-w-sm">
              <div className="truncate">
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
              {tx.conversionNote && (
                <div className="text-[10px] text-[#6B7280] truncate tabular-data" title={tx.conversionNote}>
                  {tx.conversionNote}
                </div>
              )}
            </div>
          );
        },
      }),
      columnHelper.accessor('categoryName', {
        header: t('ledger.colCategory'),
        cell: (info) => {
          const val = info.getValue();
          return val ? (
            <span className="text-xs text-[#374151] whitespace-nowrap">{val}</span>
          ) : info.row.original.type === 'TRANSFER' ? (
            <span className="text-xs text-[#6B7280] whitespace-nowrap">-</span>
          ) : (
            <span className="text-xs text-[#6B7280] whitespace-nowrap">
              {t('ledger.uncategorizedLabel')}
            </span>
          );
        },
      }),
      columnHelper.accessor('programName', {
        header: t('programs.colProgram'),
        cell: (info) => {
          const val = info.getValue();
          if (info.row.original.type === 'TRANSFER') {
            return <span className="text-xs text-[#6B7280] whitespace-nowrap">-</span>;
          }
          return val ? (
            <span className="text-xs text-[#374151] whitespace-nowrap">{val}</span>
          ) : (
            <span className="text-xs text-[#9CA3AF] whitespace-nowrap">-</span>
          );
        },
      }),
      columnHelper.accessor('fundingSourceName', {
        header: t('funding.colSource'),
        cell: (info) => {
          const val = info.getValue();
          if (info.row.original.type === 'TRANSFER') {
            return <span className="text-xs text-[#6B7280] whitespace-nowrap">-</span>;
          }
          return val ? (
            <span className="text-xs text-[#374151] whitespace-nowrap">{val}</span>
          ) : (
            <span className="text-xs text-[#9CA3AF] whitespace-nowrap">-</span>
          );
        },
      }),
      columnHelper.display({
        id: 'accountName',
        header: t('accounts.colAccount'),
        cell: (info) => {
          const tx = info.row.original;
          if (tx.type === 'TRANSFER') {
            return (
              <span className="text-xs text-[#374151] whitespace-nowrap">
                {tx.accountName || '-'} &rarr; {tx.transferAccountName || '-'}
              </span>
            );
          }
          return (
            <span className="text-xs text-[#4B5563] whitespace-nowrap">
              {tx.accountName || '-'}
            </span>
          );
        },
      }),
      columnHelper.accessor('quantity', {
        header: () => <span className="text-right block">{t('ledger.colQty')}</span>,
        cell: (info) => {
          const tx = info.row.original;
          if (tx.unit === 'Nominal' || tx.type === 'TRANSFER') {
            return <div className="text-right tabular-data text-xs text-[#9CA3AF]">-</div>;
          }
          return (
            <div className="text-right tabular-data text-xs text-[#374151]">
              {formatQuantity(info.getValue(), lang)}
            </div>
          );
        },
      }),
      columnHelper.accessor('unit', {
        header: t('ledger.colUnit'),
        cell: (info) => {
          const tx = info.row.original;
          if (tx.unit === 'Nominal' || tx.type === 'TRANSFER') {
            return <span className="text-xs text-[#9CA3AF]">-</span>;
          }
          return (
            <span className="text-xs text-[#4B5563] whitespace-nowrap">
              {info.getValue()}
            </span>
          );
        },
      }),
      columnHelper.accessor('unitPrice', {
        header: () => <span className="text-right block">{t('ledger.colUnitPrice')}</span>,
        cell: (info) => {
          const tx = info.row.original;
          if (tx.unit === 'Nominal' || tx.type === 'TRANSFER') {
            return <div className="text-right tabular-data text-xs text-[#9CA3AF]">-</div>;
          }
          return (
            <div className="text-right tabular-data text-xs text-[#4B5563]">
              {formatCurrency(info.getValue(), currency, lang)}
            </div>
          );
        },
      }),
      columnHelper.accessor('totalPrice', {
        header: () => <span className="text-right block">{t('ledger.colTotal')}</span>,
        cell: (info) => {
          const tx = info.row.original;
          const isForeign = Boolean(tx.currency && tx.currency !== currency && tx.originalTotalPrice != null);
          return (
            <div className="text-right tabular-data">
              <div
                className={clsx(
                  'text-xs font-semibold',
                  tx.approvalStatus === 'REJECTED'
                    ? 'line-through text-[#9CA3AF]'
                    : tx.type === 'TRANSFER'
                    ? 'text-[#4B5563]'
                    : 'text-[#111827]'
                )}
              >
                {formatCurrency(info.getValue(), currency, lang)}
              </div>
              {isForeign && (
                <div
                  className="text-[10px] font-normal text-[#6B7280] whitespace-nowrap"
                  title={tx.conversionNote || `1 ${tx.currency} = ${formatExchangeRate(tx.exchangeRate || 1, lang)} ${currency}`}
                >
                  {tx.currency} {formatCurrency(tx.originalTotalPrice!, tx.currency, lang)} @ {formatExchangeRate(tx.exchangeRate || 1, lang)}
                </div>
              )}
            </div>
          );
        },
      }),
      columnHelper.accessor('dataStatus', {
        header: t('ledger.colStatus'),
        cell: (info) => {
          const tx = info.row.original;
          return (
            <div className="flex items-center gap-1.5 whitespace-nowrap">
              <Badge status={info.getValue()} />
              {tx.approvalStatus === 'PENDING' && (
                <span className="px-1.5 py-0.5 rounded-[2px] bg-[#F3F4F6] border border-[#DFE3E8] text-[#374151] text-[10px] font-semibold">
                  {t('approval.pending')}
                </span>
              )}
              {tx.approvalStatus === 'REJECTED' && (
                <span
                  title={tx.approvalNote || undefined}
                  className="px-1.5 py-0.5 rounded-[2px] bg-[#F3F4F6] border border-[#DFE3E8] text-[#6B7280] text-[10px] font-semibold"
                >
                  {t('approval.rejected')}
                </span>
              )}
            </div>
          );
        },
      }),
      columnHelper.accessor('creatorName', {
        header: t('ledger.colCreator'),
        cell: (info) => (
          <span className="text-xs text-[#6B7280] whitespace-nowrap">
            {info.getValue() || '-'}
          </span>
        ),
      }),
      columnHelper.display({
        id: 'receipt',
        header: t('ledger.colReceipt'),
        cell: (info) => {
          const tx = info.row.original;
          const attCount = tx.attachmentCount ?? (tx.receiptPath ? 1 : 0);
          const hasReceipt = attCount > 0 || !!tx.receiptPath;
          return (
            <button
              type="button"
              onClick={() => onManageReceipt(tx)}
              className={clsx(
                'h-7 px-2 rounded-[3px] flex items-center justify-center gap-1 transition-colors text-xs',
                hasReceipt
                  ? 'text-[#111827] hover:bg-[#ECEEF2] font-medium'
                  : 'text-[#9CA3AF] hover:text-[#111827] hover:bg-[#F7F8FA]'
              )}
              title={hasReceipt ? t('ledger.viewReceipt') : t('ledger.uploadReceipt')}
            >
              <i className={hasReceipt ? 'fa-solid fa-paperclip' : 'fa-regular fa-file'} />
              {attCount > 1 && <span className="text-[10px] font-semibold tabular-data">{attCount}</span>}
            </button>
          );
        },
      }),
      columnHelper.display({
        id: 'actions',
        header: () => <span className="text-right block">{t('ledger.colAction')}</span>,
        cell: (info) => {
          const tx = info.row.original;
          const isPeriodLocked = closedPeriodsSet?.has(tx.txDate.slice(0, 7)) ?? false;
          if (isPeriodLocked) {
            return (
              <div className="flex items-center justify-end">
                <span
                  title={t('periods.lockedTitle', { period: tx.txDate.slice(0, 7) })}
                  className="w-6 h-6 rounded-[3px] text-[#9CA3AF] flex items-center justify-center"
                >
                  <i className="fa-solid fa-lock text-[11px]" />
                </span>
              </div>
            );
          }

          return (
            <div className="flex items-center justify-end gap-1">
              {tx.approvalStatus === 'PENDING' && canManage && onApproveTransaction && onRejectTransaction && (
                <>
                  <button
                    type="button"
                    onClick={() => onApproveTransaction(tx)}
                    aria-label={t('approval.approve')}
                    title={t('approval.approve')}
                    className="w-6 h-6 rounded-[3px] text-[#374151] bg-white hover:bg-[#ECEEF2] hover:text-[#111827] border border-[#C4CBD4] flex items-center justify-center transition-colors"
                  >
                    <i className="fa-solid fa-check text-[10px]" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onRejectTransaction(tx)}
                    aria-label={t('approval.reject')}
                    title={t('approval.reject')}
                    className="w-6 h-6 rounded-[3px] text-[#374151] bg-white hover:bg-[#ECEEF2] hover:text-[#111827] border border-[#C4CBD4] flex items-center justify-center transition-colors"
                  >
                    <i className="fa-solid fa-xmark text-[10px]" />
                  </button>
                </>
              )}

              {tx.dataStatus === 'POTENTIAL_DUPLICATE' && canManage && (
                <button
                  type="button"
                  onClick={() => onVerifyDuplicate(tx)}
                  aria-label={t('ledger.notDuplicate')}
                  title={t('ledger.notDuplicateTitle')}
                  className="h-6 px-2 text-[11px] font-medium text-[#111827] bg-white hover:bg-[#ECEEF2] border border-[#C4CBD4] rounded-[3px] transition-colors inline-flex items-center gap-1"
                >
                  <i className="fa-solid fa-check text-[10px]" />
                  <span>{t('ledger.notDuplicate')}</span>
                </button>
              )}

              {canEdit && (
                <button
                  type="button"
                  onClick={() => onEditTransaction(tx)}
                  className="w-6 h-6 rounded-[3px] text-[#6B7280] hover:text-[#111827] hover:bg-[#ECEEF2] transition-colors flex items-center justify-center"
                  title={t('ledger.editTx')}
                >
                  <i className="fa-solid fa-pen text-[11px]" />
                </button>
              )}

              {canEdit && (
                <button
                  type="button"
                  onClick={() => onDeleteTransaction(tx)}
                  className="w-6 h-6 rounded-[3px] text-[#9CA3AF] hover:text-[#111827] hover:bg-[#ECEEF2] transition-colors flex items-center justify-center"
                  title={t('ledger.deleteTx')}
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
      closedPeriodsSet,
      pagination.pageIndex,
      pagination.pageSize,
      currency,
      lang,
      t,
      onEditTransaction,
      onDeleteTransaction,
      onVerifyDuplicate,
      onApproveTransaction,
      onRejectTransaction,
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
        groupBy === 'PROGRAM'
          ? tx.programName || t('programs.unassigned')
          : groupBy === 'CATEGORY'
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

  const activeFilterCount = [
    selectedCategory !== 'ALL',
    selectedProgram !== 'ALL',
    selectedFundingSource !== 'ALL',
    selectedAccount !== 'ALL',
    selectedStatus !== 'ALL',
    selectedApproval !== 'ALL',
    selectedType !== 'ALL',
    Boolean(startDate),
    Boolean(endDate),
  ].filter(Boolean).length;

  const renderMobileTxCard = (tx: Transaction) => {
    const isLocked = closedPeriodsSet?.has(tx.txDate.slice(0, 7)) ?? false;
    const isIncome = tx.type === 'INCOME';
    const isTransfer = tx.type === 'TRANSFER';
    const statusDotColor =
      tx.dataStatus === 'INCOMPLETE'
        ? 'bg-[#C92A2A]'
        : tx.dataStatus === 'POTENTIAL_DUPLICATE'
        ? 'bg-[#B45309]'
        : 'bg-[#15803D]';
    const statusLabel =
      tx.dataStatus === 'INCOMPLETE'
        ? t('status.INCOMPLETE')
        : tx.dataStatus === 'POTENTIAL_DUPLICATE'
        ? t('status.POTENTIAL_DUPLICATE')
        : t('status.OK');

    return (
      <div key={tx.id} className="p-3 bg-white border-b border-[#ECEFF2] last:border-b-0 space-y-2">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center flex-wrap gap-1.5 text-[11px] text-[#6B7280] tabular-data">
            <span className="font-medium text-[#374151]">{tx.txDate}</span>
            <span>&bull;</span>
            <span>
              {isTransfer
                ? t('accounts.typeTransfer')
                : isIncome
                ? t('ledger.typeIncome')
                : t('ledger.typeExpense')}
            </span>
            {!isTransfer && !isIncome && tx.expenseKind === 'DEBT_SETTLEMENT' && (
              <span className="px-1 py-0.2 rounded-[2px] border border-[#C4CBD4] text-[10px] font-medium text-[#111827]">
                {t('ledger.settlementBadge')}
              </span>
            )}
            <span>&bull;</span>
            <span className="inline-flex items-center gap-1 text-[#374151]">
              <span className={clsx('w-1.5 h-1.5 rounded-full', statusDotColor)} />
              <span>{statusLabel}</span>
            </span>
          </div>

          <div className="text-right shrink-0 tabular-data">
            <div
              className={clsx(
                'text-sm font-semibold',
                isIncome ? 'text-[#15803D]' : 'text-[#111827]'
              )}
            >
              {isIncome ? '+' : ''}
              {formatCurrency(tx.totalPrice, currency, lang)}
            </div>
            {tx.currency && tx.currency !== currency && tx.originalTotalPrice != null && (
              <div className="text-[10px] text-[#6B7280]">
                {tx.currency} {formatCurrency(tx.originalTotalPrice, tx.currency, lang)} @ {formatExchangeRate(tx.exchangeRate || 1, lang)}
              </div>
            )}
          </div>
        </div>

        <div>
          <div className="text-[13px] font-medium text-[#111827] leading-snug break-words">
            {tx.description}
          </div>
          {tx.conversionNote && (
            <div className="text-[11px] text-[#4B5563] mt-0.5 tabular-data break-words">
              {tx.conversionNote}
            </div>
          )}
          {tx.verificationNote && (
            <div className="text-[11px] text-[#6B7280] mt-0.5 break-words">
              {tx.verificationNote}
            </div>
          )}
        </div>

        <div className="flex items-center flex-wrap gap-x-2 gap-y-1 text-[11px] text-[#6B7280] tabular-data">
          <span>{tx.categoryName || t('ledger.uncategorizedLabel')}</span>
          {tx.programName && (
            <>
              <span>&bull;</span>
              <span className="text-[#374151]">{tx.programName}</span>
            </>
          )}
          {tx.fundingSourceName && (
            <>
              <span>&bull;</span>
              <span className="text-[#374151]">{tx.fundingSourceName}</span>
            </>
          )}
          <span>&bull;</span>
          <span>{tx.accountName || '-'}</span>
          {tx.unit !== 'Nominal' && tx.type !== 'TRANSFER' && (
            <>
              <span>&bull;</span>
              <span>
                {formatQuantity(tx.quantity, lang)} {tx.unit} &times; {formatCurrency(tx.unitPrice, currency, lang)}
              </span>
            </>
          )}
        </div>

        <div className="pt-2 border-t border-[#F3F4F6] flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => onManageReceipt(tx)}
            className="h-8 px-2.5 rounded-[3px] border border-[#DFE3E8] bg-[#F7F8FA] text-xs font-medium text-[#374151] hover:text-[#111827] inline-flex items-center gap-1.5"
          >
            <i className="fa-regular fa-file-lines text-xs" />
            <span>{t('ledger.colReceipt')}</span>
            {(tx.attachmentCount ?? (tx.receiptPath ? 1 : 0)) > 0 && (
              <span className="px-1.5 py-0.2 bg-[#1F2937] text-white rounded-[2px] text-[10px] tabular-data">
                {tx.attachmentCount ?? 1}
              </span>
            )}
          </button>

          <div className="flex items-center gap-1.5">
            {isLocked ? (
              <span className="h-8 px-2 inline-flex items-center gap-1 text-[11px] text-[#6B7280]">
                <i className="fa-solid fa-lock text-[10px]" />
                <span>{t('periods.statusClosed')}</span>
              </span>
            ) : (
              <>
                {tx.approvalStatus === 'PENDING' && canManage && onApproveTransaction && onRejectTransaction && (
                  <>
                    <button
                      type="button"
                      onClick={() => onApproveTransaction(tx)}
                      className="h-8 px-2.5 text-xs font-medium text-[#111827] bg-white hover:bg-[#ECEEF2] border border-[#C4CBD4] rounded-[3px] inline-flex items-center gap-1"
                    >
                      <i className="fa-solid fa-check text-[10px] text-[#15803D]" />
                      <span>{t('approval.approve')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onRejectTransaction(tx)}
                      className="h-8 px-2.5 text-xs font-medium text-[#111827] bg-white hover:bg-[#ECEEF2] border border-[#C4CBD4] rounded-[3px] inline-flex items-center gap-1"
                    >
                      <i className="fa-solid fa-xmark text-[10px] text-[#C92A2A]" />
                      <span>{t('approval.reject')}</span>
                    </button>
                  </>
                )}

                {tx.dataStatus === 'POTENTIAL_DUPLICATE' && canManage && (
                  <button
                    type="button"
                    onClick={() => onVerifyDuplicate(tx)}
                    className="h-8 px-2.5 text-xs font-medium text-[#111827] bg-white hover:bg-[#ECEEF2] border border-[#C4CBD4] rounded-[3px] inline-flex items-center gap-1"
                  >
                    <i className="fa-solid fa-check text-[10px]" />
                    <span>{t('ledger.notDuplicate')}</span>
                  </button>
                )}

                {canEdit && (
                  <button
                    type="button"
                    onClick={() => onEditTransaction(tx)}
                    aria-label={t('ledger.editTx')}
                    className="w-8 h-8 rounded-[3px] text-[#4B5563] hover:text-[#111827] hover:bg-[#ECEEF2] flex items-center justify-center"
                  >
                    <i className="fa-solid fa-pen text-xs" />
                  </button>
                )}

                {canEdit && (
                  <button
                    type="button"
                    onClick={() => onDeleteTransaction(tx)}
                    aria-label={t('ledger.deleteTx')}
                    className="w-8 h-8 rounded-[3px] text-[#6B7280] hover:text-[#111827] hover:bg-[#ECEEF2] flex items-center justify-center"
                  >
                    <i className="fa-regular fa-trash-can text-xs" />
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="flex flex-col">
      {/* Top Control & Filter Strip */}
      <div className="bg-[#F7F8FA] border-b border-[#DFE3E8] px-3 sm:px-4 py-2 flex flex-wrap items-center justify-between gap-2">
        {/* Left: Search & Facet Filters */}
        <div className="w-full md:w-auto flex flex-wrap items-center gap-1.5">
          <div className="w-full sm:w-56 flex items-center gap-1.5">
            <div className="relative flex-1">
              <div className="absolute inset-y-0 left-0 pl-2.5 flex items-center pointer-events-none text-[#6B7280]">
                <i className="fa-solid fa-magnifying-glass text-[11px]" />
              </div>
              <input
                type="text"
                placeholder={t('ledger.searchPlaceholder')}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full h-9 md:h-7 pl-7 pr-6 rounded-[3px] border border-[#C4CBD4] bg-white text-xs text-[#111827] placeholder:text-[#9CA3AF] focus:outline-none focus:border-[#1F2937]"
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

            <button
              type="button"
              onClick={() => setShowMobileFilters((v) => !v)}
              aria-expanded={showMobileFilters}
              className={clsx(
                'md:hidden h-9 px-2.5 rounded-[3px] border text-xs font-medium inline-flex items-center gap-1.5 shrink-0 transition-colors',
                showMobileFilters || activeFilterCount > 0
                  ? 'bg-[#1F2937] text-white border-[#1F2937]'
                  : 'bg-white text-[#374151] border-[#C4CBD4]'
              )}
            >
              <i className="fa-solid fa-sliders text-[11px]" />
              <span>{t('ledger.filtersToggle')}</span>
              {activeFilterCount > 0 && (
                <span className="px-1.5 py-0.2 rounded-full bg-white/20 text-[10px] tabular-data">
                  {activeFilterCount}
                </span>
              )}
            </button>
          </div>

          <div
            className={clsx(
              'w-full md:w-auto flex-wrap items-center gap-1.5',
              showMobileFilters ? 'flex' : 'hidden md:flex'
            )}
          >

          <div className="inline-flex items-center h-7 px-2 rounded-[3px] bg-white border border-[#C4CBD4] text-xs gap-1">
            <span className="text-[10px] font-semibold uppercase tracking-wide text-[#6B7280]">{t('ledger.filterType')}</span>
            <select
              value={selectedType}
              onChange={(e) => setSelectedType(e.target.value)}
              className="bg-transparent text-xs font-medium text-[#111827] focus:outline-none cursor-pointer"
              aria-label="Filter Tipe"
            >
              <option value="ALL">{t('common.all')}</option>
              <option value="EXPENSE">{t('ledger.typeExpense')}</option>
              <option value="INCOME">{t('ledger.typeIncome')}</option>
              <option value="TRANSFER">{t('accounts.typeTransfer')}</option>
            </select>
          </div>

          {accounts.length > 0 && (
            <div className="inline-flex items-center h-7 px-2 rounded-[3px] bg-white border border-[#C4CBD4] text-xs gap-1">
              <span className="text-[10px] font-semibold uppercase tracking-wide text-[#6B7280]">{t('accounts.colAccount')}</span>
              <select
                value={selectedAccount}
                onChange={(e) => setSelectedAccount(e.target.value)}
                className="bg-transparent text-xs font-medium text-[#111827] focus:outline-none cursor-pointer max-w-[130px]"
                aria-label="Filter Rekening"
              >
                <option value="ALL">{t('common.all')}</option>
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {programs.length > 0 && (
            <div className="inline-flex items-center h-7 px-2 rounded-[3px] bg-white border border-[#C4CBD4] text-xs gap-1">
              <span className="text-[10px] font-semibold uppercase tracking-wide text-[#6B7280]">{t('programs.colProgram')}</span>
              <select
                value={selectedProgram}
                onChange={(e) => setSelectedProgram(e.target.value)}
                className="bg-transparent text-xs font-medium text-[#111827] focus:outline-none cursor-pointer max-w-[130px]"
                aria-label="Filter Program"
              >
                <option value="ALL">{t('common.all')}</option>
                <option value="UNASSIGNED">{t('programs.unassigned')}</option>
                {programs.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {fundingSources.length > 0 && (
            <div className="inline-flex items-center h-7 px-2 rounded-[3px] bg-white border border-[#C4CBD4] text-xs gap-1">
              <span className="text-[10px] font-semibold uppercase tracking-wide text-[#6B7280]">{t('funding.colSource')}</span>
              <select
                value={selectedFundingSource}
                onChange={(e) => setSelectedFundingSource(e.target.value)}
                className="bg-transparent text-xs font-medium text-[#111827] focus:outline-none cursor-pointer max-w-[130px]"
                aria-label="Filter Sumber Dana"
              >
                <option value="ALL">{t('common.all')}</option>
                <option value="UNASSIGNED">{t('funding.unassigned')}</option>
                {fundingSources.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="inline-flex items-center h-7 px-2 rounded-[3px] bg-white border border-[#C4CBD4] text-xs gap-1">
            <span className="text-[10px] font-semibold uppercase tracking-wide text-[#6B7280]">{t('ledger.filterCategory')}</span>
            <select
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              className="bg-transparent text-xs font-medium text-[#111827] focus:outline-none cursor-pointer max-w-[130px]"
              aria-label="Filter Kategori"
            >
              <option value="ALL">{t('common.all')}</option>
              <option value="UNCATEGORIZED">{t('ledger.uncategorizedOption')}</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div className="inline-flex items-center h-7 px-2 rounded-[3px] bg-white border border-[#C4CBD4] text-xs gap-1">
            <span className="text-[10px] font-semibold uppercase tracking-wide text-[#6B7280]">{t('ledger.filterStatus')}</span>
            <select
              value={selectedStatus}
              onChange={(e) => setSelectedStatus(e.target.value)}
              className="bg-transparent text-xs font-medium text-[#111827] focus:outline-none cursor-pointer"
              aria-label="Filter Status"
            >
              <option value="ALL">{t('common.all')}</option>
              <option value="ANOMALIES">{t('ledger.needsReviewOption', { count: anomalyCount })}</option>
              <option value="OK">{t('status.OK')}</option>
              <option value="POTENTIAL_DUPLICATE">{t('status.POTENTIAL_DUPLICATE')}</option>
              <option value="INCOMPLETE">{t('status.INCOMPLETE')}</option>
              <option value="VERIFIED_DUPLICATE_OK">{t('status.VERIFIED_DUPLICATE_OK')}</option>
            </select>
          </div>

          <div className="inline-flex items-center h-7 px-2 rounded-[3px] bg-white border border-[#C4CBD4] text-xs gap-1">
            <span className="text-[10px] font-semibold uppercase tracking-wide text-[#6B7280]">{t('approval.approve')}</span>
            <select
              value={selectedApproval}
              onChange={(e) => setSelectedApproval(e.target.value)}
              className="bg-transparent text-xs font-medium text-[#111827] focus:outline-none cursor-pointer"
              aria-label="Filter Persetujuan"
            >
              <option value="ALL">{t('common.all')}</option>
              <option value="PENDING">{t('approval.pending')}</option>
              <option value="APPROVED">{t('approval.approved')}</option>
              <option value="REJECTED">{t('approval.rejected')}</option>
            </select>
          </div>

          <div className="inline-flex items-center h-7 px-2 rounded-[3px] bg-white border border-[#C4CBD4] text-xs gap-1">
            <span className="text-[10px] font-semibold uppercase tracking-wide text-[#6B7280]">{t('ledger.filterPeriod')}</span>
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
              <span>{t('common.reset')}</span>
            </button>
          )}
          </div>
        </div>

        {/* Right: Grouping, Export/Import & Primary Action */}
        <div className="w-full md:w-auto flex items-center flex-wrap gap-1.5">
          <div className="inline-flex items-center h-7 px-2 rounded-[3px] border border-[#C4CBD4] bg-white text-xs text-[#374151] gap-1.5">
            <i className="fa-solid fa-layer-group text-[10px] text-[#6B7280]" />
            <select
              value={groupBy}
              onChange={(e) => setGroupBy(e.target.value as GroupByMode)}
              className="bg-transparent text-xs font-medium text-[#111827] focus:outline-none cursor-pointer"
              aria-label="Kelompokkan Baris"
            >
              <option value="NONE">{t('ledger.groupNone')}</option>
              <option value="PROGRAM">{t('programs.chartTab')}</option>
              <option value="CATEGORY">{t('ledger.groupCategory')}</option>
              <option value="MONTH">{t('ledger.groupMonth')}</option>
            </select>
          </div>

          <Button
            variant="ghost"
            size="sm"
            onClick={onExportExcel}
            icon="fa-solid fa-file-excel"
          >
            {t('common.exportExcel')}
          </Button>

          {canEdit && (
            <Button
              variant="ghost"
              size="sm"
              onClick={onImportExcel}
              icon="fa-solid fa-file-import"
            >
              {t('common.importExcel')}
            </Button>
          )}

          {canEdit && onSmartImport && (
            <Button
              variant="ghost"
              size="sm"
              onClick={onSmartImport}
              icon="fa-solid fa-receipt"
            >
              {t('ledger.scanReceipt')}
            </Button>
          )}

          {canEdit && (
            <Button
              variant="primary"
              size="sm"
              onClick={onAddTransaction}
              icon="fa-solid fa-plus"
            >
              {t('ledger.addTx')}
            </Button>
          )}
        </div>
      </div>

      {/* Main Recessed Workspace Canvas */}
      <div className="bg-[#F4F5F7] p-3 sm:p-4 space-y-3 min-h-[calc(100vh-88px)]">
        {/* Row 1: Ledger Telemetry Tiles */}
        <div className={clsx('grid gap-3', groupType === 'MAIN' || isSubGroup ? 'grid-cols-1 sm:grid-cols-3' : 'grid-cols-2 lg:grid-cols-4')}>
          <div className="bg-white border border-[#DFE3E8] rounded-[4px] px-3 sm:px-4 py-3">
            <span className="label-sm">{t('ledger.tileTotalTx')}</span>
            <div className="text-base sm:text-xl font-semibold tabular-data text-[#111827] mt-1 break-words">
              {filteredData.length}
            </div>
            <div className="text-[11px] text-[#6B7280] tabular-data mt-0.5">
              {t('ledger.fromTotalRows', { count: transactions.length })}
            </div>
          </div>

          {groupType !== 'MAIN' && (
            <div className="bg-white border border-[#DFE3E8] rounded-[4px] px-3 sm:px-4 py-3">
              <span className="label-sm">{t('ledger.tileTotalExpense')}</span>
              <div className="text-base sm:text-xl font-semibold tabular-data text-[#111827] mt-1 break-words">
                {formatCurrency(telemetry.expenseTotal, currency, lang)}
              </div>
              <div className="text-[11px] text-[#6B7280] tabular-data mt-0.5">
                {t('ledger.outTxCount', { count: telemetry.expenseCount })}
              </div>
            </div>
          )}

          {!isSubGroup && (
            <div className="bg-white border border-[#DFE3E8] rounded-[4px] px-3 sm:px-4 py-3">
              <span className="label-sm">{t('ledger.tileTotalIncome')}</span>
              <div className="text-base sm:text-xl font-semibold tabular-data text-[#111827] mt-1 break-words">
                {formatCurrency(telemetry.incomeTotal, currency, lang)}
              </div>
              <div className="text-[11px] text-[#6B7280] tabular-data mt-0.5">
                {t('ledger.inTxCount', { count: telemetry.incomeCount })}
              </div>
            </div>
          )}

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
                  ? 'border-[#1F2937] cursor-pointer'
                  : 'border-[#DFE3E8] hover:border-[#9CA3AF] cursor-pointer'
                : 'border-[#DFE3E8]'
            )}
          >
            <span className="label-sm">{t('ledger.tileStatusReceipt')}</span>
            <div className="mt-1 flex items-center gap-1.5 text-base sm:text-lg font-semibold">
              {anomalyCount > 0 ? (
                <span className="inline-flex items-center gap-1.5 text-[#111827] tabular-data">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#B45309] shrink-0" />
                  <span>{t('ledger.needsReviewCount', { count: anomalyCount })}</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 text-[#111827]">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#15803D] shrink-0" />
                  <span>{t('kpi.allGood')}</span>
                </span>
              )}
            </div>
            <div className="text-[11px] text-[#6B7280] tabular-data mt-0.5">
              {t('ledger.receiptCountRows', { count: telemetry.receiptCount, total: filteredData.length })}
            </div>
          </div>
        </div>

        {/* Row 2: White Bordered Ledger Data Panel */}
        <div className="bg-white border border-[#DFE3E8] rounded-[4px] overflow-hidden">
          <div className="px-4 py-2.5 border-b border-[#DFE3E8] bg-white flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <h2 className="text-xs font-semibold uppercase tracking-[0.04em] text-[#374151]">
                {t('ledger.tableTitle')}
              </h2>
              {groupBy !== 'NONE' && (
                <span className="text-xs text-[#6B7280]">
                  &bull; {groupBy === 'CATEGORY' ? t('ledger.groupedByCategory') : t('ledger.groupedByMonth')}
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              {onRefresh && (
                <button
                  type="button"
                  onClick={onRefresh}
                  className="h-6 px-2 text-[11px] text-[#4B5563] hover:text-[#111827] hover:bg-[#ECEEF2] rounded-[3px] inline-flex items-center gap-1 transition-colors"
                  title={t('common.refresh')}
                  aria-label={t('common.refresh')}
                >
                  <i className="fa-solid fa-arrows-rotate text-[10px]" />
                  <span className="hidden sm:inline">{t('common.refresh')}</span>
                </button>
              )}
            </div>
          </div>

          {/* Mobile Card List (< md) */}
          <div className="md:hidden bg-white">
            {groupBy === 'NONE' ? (
              table.getRowModel().rows.length > 0 ? (
                table.getRowModel().rows.map((row) => renderMobileTxCard(row.original))
              ) : (
                <div className="py-12 text-center text-[#6B7280] text-xs px-4">
                  {t('ledger.noMatchingRows')}
                </div>
              )
            ) : groupedSections.length > 0 ? (
              groupedSections.map((group) => {
                const isCollapsed = !!collapsedGroups[group.key];
                return (
                  <div key={group.key} className="border-b border-[#DFE3E8] last:border-b-0">
                    <button
                      type="button"
                      onClick={() => toggleGroupExpand(group.key)}
                      className="w-full px-3 py-2.5 bg-[#F7F8FA] flex items-center justify-between gap-2 text-left text-xs font-semibold text-[#111827]"
                    >
                      <span className="inline-flex items-center gap-2 min-w-0">
                        <i
                          className={clsx(
                            'fa-solid text-[10px] text-[#4B5563] w-3',
                            isCollapsed ? 'fa-chevron-right' : 'fa-chevron-down'
                          )}
                        />
                        <span className="truncate">{group.label}</span>
                        <span className="text-[11px] font-normal text-[#6B7280] tabular-data">
                          ({group.rows.length})
                        </span>
                      </span>
                      <span className="tabular-data shrink-0">{formatCurrency(group.totalExpense, currency, lang)}</span>
                    </button>
                    {!isCollapsed && group.rows.map((row) => renderMobileTxCard(row.original))}
                  </div>
                );
              })
            ) : (
              <div className="py-12 text-center text-[#6B7280] text-xs px-4">
                {t('ledger.noMatchingRows')}
              </div>
            )}
          </div>

          <div
            tabIndex={0}
            role="region"
            aria-label={t('ledger.tableTitle')}
            className="hidden md:block overflow-x-auto bg-white"
          >
            <table className="w-full text-left text-[13px] border-collapse">
              <thead>
                {table.getHeaderGroups().map((headerGroup) => (
                  <tr
                    key={headerGroup.id}
                    className="h-9 bg-[#F7F8FA] border-b border-[#DFE3E8]"
                  >
                    {headerGroup.headers.map((header) => (
                      <th
                        key={header.id}
                        className="px-3 label-sm cursor-pointer select-none whitespace-nowrap hover:bg-[#ECEEF2]/60 transition-colors"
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
                      return (
                        <tr
                          key={row.id}
                          className="h-10 border-b border-[#ECEFF2] last:border-b-0 hover:bg-[#F7F8FA] transition-colors"
                        >
                          {row.getVisibleCells().map((cell) => (
                            <td key={cell.id} className="px-3 py-1 whitespace-nowrap">
                              {flexRender(cell.column.columnDef.cell, cell.getContext())}
                            </td>
                          ))}
                        </tr>
                      );
                    })
                  ) : (
                    <tr>
                      <td colSpan={columns.length} className="py-12 text-center text-[#6B7280] text-xs">
                        {t('ledger.noMatchingRows')}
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
                            {formatCurrency(group.totalExpense, currency, lang)}
                          </td>
                          <td colSpan={columns.length - 9} className="px-2.5 text-xs text-[#6B7280]">
                            {group.totalIncome > 0 && (
                              <span className="text-[#374151] tabular-data">
                                +{formatCurrency(group.totalIncome, currency, lang)}
                              </span>
                            )}
                          </td>
                        </tr>
                        {!isCollapsed &&
                          group.rows.map((row) => {
                            return (
                              <tr
                                key={row.id}
                                className="h-9 border-b border-[#ECEFF2] last:border-b-0 hover:bg-[#F7F8FA] transition-colors"
                              >
                                {row.getVisibleCells().map((cell) => (
                                  <td key={cell.id} className="px-3 py-1 whitespace-nowrap">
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
                <span>{t('ledger.showRows')}</span>
                <select
                  value={table.getState().pagination.pageSize}
                  onChange={(e) => {
                    table.setPageSize(Number(e.target.value));
                  }}
                  className="h-7 px-2 bg-white border border-[#C4CBD4] rounded-[3px] text-[#111827] font-medium focus:outline-none focus:border-[#1F2937]"
                >
                  {[25, 50, 100].map((size) => (
                    <option key={size} value={size}>
                      {t('ledger.rowsSuffix', { size })}
                    </option>
                  ))}
                  <option value={Math.max(filteredData.length, 1000)}>{t('common.all')}</option>
                </select>
                <span className="text-[#DFE3E8]">|</span>
                <span className="tabular-data text-[#374151]">
                  {filteredData.length === 0
                    ? t('ledger.zeroTx')
                    : t('ledger.rangeOf', {
                        start: table.getState().pagination.pageIndex * table.getState().pagination.pageSize + 1,
                        end: Math.min(
                          (table.getState().pagination.pageIndex + 1) * table.getState().pagination.pageSize,
                          filteredData.length
                        ),
                        total: filteredData.length,
                      })}
                </span>
              </div>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => table.setPageIndex(0)}
                  disabled={!table.getCanPreviousPage()}
                  className="h-8 w-8 sm:h-7 sm:w-7 rounded-[3px] bg-white border border-[#C4CBD4] flex items-center justify-center disabled:opacity-40 disabled:cursor-not-allowed hover:bg-[#ECEEF2] transition-colors"
                  title="Halaman Pertama"
                  aria-label="Halaman Pertama"
                >
                  <i className="fa-solid fa-angles-left text-[10px]" />
                </button>
                <button
                  type="button"
                  onClick={() => table.previousPage()}
                  disabled={!table.getCanPreviousPage()}
                  className="h-8 w-8 sm:h-7 sm:w-7 rounded-[3px] bg-white border border-[#C4CBD4] flex items-center justify-center disabled:opacity-40 disabled:cursor-not-allowed hover:bg-[#ECEEF2] transition-colors"
                  title="Sebelumnya"
                  aria-label="Sebelumnya"
                >
                  <i className="fa-solid fa-angle-left text-[10px]" />
                </button>

                <span className="px-2 tabular-data text-[#374151]">
                  {t('ledger.pageOf', {
                    current: table.getPageCount() === 0 ? 0 : table.getState().pagination.pageIndex + 1,
                    total: table.getPageCount(),
                  })}
                </span>

                <button
                  type="button"
                  onClick={() => table.nextPage()}
                  disabled={!table.getCanNextPage()}
                  className="h-8 w-8 sm:h-7 sm:w-7 rounded-[3px] bg-white border border-[#C4CBD4] flex items-center justify-center disabled:opacity-40 disabled:cursor-not-allowed hover:bg-[#ECEEF2] transition-colors"
                  title="Selanjutnya"
                  aria-label="Selanjutnya"
                >
                  <i className="fa-solid fa-angle-right text-[10px]" />
                </button>
                <button
                  type="button"
                  onClick={() => table.setPageIndex(table.getPageCount() - 1)}
                  disabled={!table.getCanNextPage()}
                  className="h-8 w-8 sm:h-7 sm:w-7 rounded-[3px] bg-white border border-[#C4CBD4] flex items-center justify-center disabled:opacity-40 disabled:cursor-not-allowed hover:bg-[#ECEEF2] transition-colors"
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
