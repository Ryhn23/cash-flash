import React, { useState, useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../api/client.js';
import { useAppStore } from '../store/useAppStore.js';
import type {
  AnalyticsReport,
  GroupCategory,
  GroupProgram,
  FundingSource,
  CurrencyCode,
} from '../types/index.js';
import { KpiCards } from '../components/dashboard/KpiCards.js';
import { CategoryBreakdownTable } from '../components/dashboard/CategoryBreakdownTable.js';
import { ProgramBudgetTable } from '../components/dashboard/ProgramBudgetTable.js';
import { SpendCharts, TopExpensesPanel } from '../components/dashboard/SpendCharts.js';
import { TransactionModal } from '../components/ledger/TransactionModal.js';
import { Button } from '../components/ui/Button.js';
import { formatCurrency, formatDateIndo } from '../utils/format.js';
import { useTranslation } from '../i18n/index.js';
import clsx from 'clsx';

type PeriodPreset = 'ALL' | '7D' | '30D' | '90D' | 'THIS_MONTH';

function toIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export const DashboardPage: React.FC = () => {
  const queryClient = useQueryClient();
  const { user, activeGroup, setActiveTab } = useAppStore();
  const { t, lang } = useTranslation();
  const [period, setPeriod] = useState<PeriodPreset>('ALL');
  const [txModalInitial, setTxModalInitial] = useState<{
    type: 'EXPENSE' | 'INCOME' | 'TRANSFER';
    accountId?: string;
    currency?: CurrencyCode;
    entryMode?: 'ITEMIZED' | 'LUMP_SUM';
  } | null>(null);

  const canEdit =
    activeGroup?.userRole === 'GROUP_MANAGER' ||
    activeGroup?.userRole === 'EDITOR' ||
    user?.systemRole === 'SUPER_ADMIN';
  const canManage =
    activeGroup?.userRole === 'GROUP_MANAGER' || user?.systemRole === 'SUPER_ADMIN';

  const { data: catData } = useQuery<{ success: boolean; categories: GroupCategory[] }>({
    queryKey: ['group-categories', activeGroup?.id],
    queryFn: () =>
      activeGroup
        ? api.get(`/api/groups/${activeGroup.id}/categories`)
        : Promise.resolve({ success: true, categories: [] }),
    enabled: !!activeGroup && !!txModalInitial,
  });

  const { data: progData } = useQuery<{ success: boolean; programs: GroupProgram[] }>({
    queryKey: ['group-programs', activeGroup?.id],
    queryFn: () =>
      activeGroup
        ? api.get(`/api/groups/${activeGroup.id}/programs`)
        : Promise.resolve({ success: true, programs: [] }),
    enabled: !!activeGroup && !!txModalInitial,
  });

  const { data: fundData } = useQuery<{ success: boolean; fundingSources: FundingSource[] }>({
    queryKey: ['group-funding-sources', activeGroup?.id],
    queryFn: () =>
      activeGroup
        ? api.get(`/api/groups/${activeGroup.id}/funding-sources`)
        : Promise.resolve({ success: true, fundingSources: [] }),
    enabled: !!activeGroup && !!txModalInitial,
  });

  const { data: unitData } = useQuery<{ success: boolean; units: string[] }>({
    queryKey: ['group-units', activeGroup?.id],
    queryFn: () =>
      activeGroup
        ? api.get(`/api/groups/${activeGroup.id}/units`)
        : Promise.resolve({ success: true, units: [] }),
    enabled: !!activeGroup && !!txModalInitial,
  });

  const handleQuickTxSubmit = async (payload: any) => {
    if (!activeGroup) return;
    await api.post(`/api/groups/${activeGroup.id}/transactions`, payload);
    queryClient.invalidateQueries({ queryKey: ['analytics', activeGroup.id] });
    queryClient.invalidateQueries({ queryKey: ['accounts', activeGroup.id] });
    queryClient.invalidateQueries({ queryKey: ['transactions', activeGroup.id] });
    queryClient.invalidateQueries({ queryKey: ['group-programs', activeGroup.id] });
    queryClient.invalidateQueries({ queryKey: ['group-funding-sources', activeGroup.id] });
    queryClient.invalidateQueries({ queryKey: ['periods', activeGroup.id] });
    queryClient.invalidateQueries({ queryKey: ['reports', activeGroup.id] });
  };

  const { startDate, endDate } = useMemo(() => {
    if (period === 'ALL') return { startDate: undefined, endDate: undefined };
    const now = new Date();
    const end = toIsoDate(now);
    const startObj = new Date(now);
    if (period === '7D') startObj.setDate(now.getDate() - 6);
    else if (period === '30D') startObj.setDate(now.getDate() - 29);
    else if (period === '90D') startObj.setDate(now.getDate() - 89);
    else if (period === 'THIS_MONTH') startObj.setDate(1);
    return { startDate: toIsoDate(startObj), endDate: end };
  }, [period]);

  const { data, isLoading, refetch } = useQuery<{ success: boolean } & AnalyticsReport>({
    queryKey: ['analytics', activeGroup?.id, startDate, endDate],
    queryFn: () => {
      if (!activeGroup) return Promise.reject('No group');
      const params = new URLSearchParams();
      if (startDate) params.set('startDate', startDate);
      if (endDate) params.set('endDate', endDate);
      const qs = params.toString();
      return api.get(`/api/groups/${activeGroup.id}/analytics${qs ? `?${qs}` : ''}`);
    },
    enabled: !!activeGroup,
  });

  if (!activeGroup) {
    return (
      <div className="bg-[#F4F5F7] min-h-[calc(100vh-48px)] p-4 flex items-center justify-center">
        <div className="bg-white border border-[#DFE3E8] rounded-[4px] p-6 text-center max-w-sm w-full">
          <i className="fa-solid fa-layer-group text-2xl text-[#9CA3AF] mb-3" />
          <h3 className="text-sm font-semibold text-[#111827]">{t('common.noGroupActiveTitle')}</h3>
          <p className="text-[13px] text-[#6B7280] mt-1 leading-relaxed">
            {user?.systemRole === 'SUPER_ADMIN'
              ? t('common.noGroupAdminDesc')
              : t('common.noGroupMemberDesc')}
          </p>
          {user?.systemRole === 'SUPER_ADMIN' && (
            <Button
              variant="primary"
              size="sm"
              className="mt-4"
              onClick={() => setActiveTab('admin')}
              icon="fa-solid fa-shield-halved"
            >
              {t('common.openAdmin')}
            </Button>
          )}
        </div>
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="bg-[#F4F5F7] min-h-[calc(100vh-44px)] p-4 flex flex-col items-center justify-center text-[#6B7280]">
        <i className="fa-solid fa-circle-notch fa-spin text-xl mb-2 text-[#1F2937]" />
        <p className="text-xs font-medium">{t('dashboard.loading', { name: activeGroup.name })}</p>
      </div>
    );
  }

  const groupCurrency = data?.currency || activeGroup.currency || 'IDR';
  const kpis = data?.kpis;
  const accountBalances = data?.accountBalances || [];
  const categories = data?.categoryBreakdown || [];
  const programs = data?.programBreakdown || [];
  const timeline = data?.timeline || [];
  const topExpenses = data?.topExpenses || [];

  const periodOptions: Array<{ id: PeriodPreset; label: string }> = [
    { id: 'ALL', label: t('dashboard.periodAll') },
    { id: '7D', label: t('dashboard.period7d') },
    { id: '30D', label: t('dashboard.period30d') },
    { id: '90D', label: t('dashboard.period90d') },
    { id: 'THIS_MONTH', label: t('dashboard.periodMonth') },
  ];

  const handleExportExcel = () => {
    window.location.href = `/api/groups/${activeGroup.id}/export`;
  };

  return (
    <div className="flex flex-col">
      {/* Top Control & Period Filter Strip */}
      <div className="bg-[#F7F8FA] border-b border-[#DFE3E8] px-3 sm:px-4 py-2 flex flex-wrap items-center justify-between gap-2">
        <div className="w-full sm:w-auto flex items-center gap-2 min-w-0">
          <div className="inline-flex items-center bg-white p-0.5 rounded-[3px] border border-[#C4CBD4] text-xs max-w-full overflow-x-auto no-scrollbar">
            {periodOptions.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setPeriod(opt.id)}
                className={clsx(
                  'px-2.5 py-1.5 sm:py-1 rounded-[2px] font-medium transition-colors whitespace-nowrap shrink-0',
                  period === opt.id
                    ? 'bg-[#1F2937] text-white'
                    : 'text-[#4B5563] hover:text-[#111827] hover:bg-[#F7F8FA]'
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {startDate && endDate && (
            <span className="text-[11px] text-[#6B7280] tabular-data hidden sm:inline">
              {formatDateIndo(startDate, lang)} &ndash; {formatDateIndo(endDate, lang)}
            </span>
          )}
        </div>

        <div className="w-full sm:w-auto flex items-center justify-between sm:justify-end flex-wrap gap-1.5">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => refetch()}
            icon="fa-solid fa-arrows-rotate"
          >
            {t('common.refresh')}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={handleExportExcel}
            icon="fa-solid fa-file-excel"
          >
            {t('common.exportExcelShort')}
          </Button>
          <Button
            variant="primary"
            size="sm"
            onClick={() => setActiveTab('ledger')}
            icon="fa-solid fa-table-list"
          >
            {t('dashboard.openLedger')}
          </Button>
        </div>
      </div>

      {/* Discrepancy Alert Banner if Selisih exists */}
      {kpis && kpis.reconciliationStatus !== 'OK - Sama' && (
        <div className="px-4 py-2.5 border-b border-[#DFE3E8] bg-[#F7F8FA] text-[#111827] flex items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2">
            <i className="fa-solid fa-triangle-exclamation text-xs text-[#B91C1C] shrink-0" />
            <span>
              <strong>{t('dashboard.balanceDiffLabel')}</strong>{' '}
              <span className="tabular-data">
                {t('dashboard.totalCash')} ({formatCurrency(kpis.sumFromLedger, groupCurrency, lang)}) &ne; {t('dashboard.totalBreakdown')} ({formatCurrency(kpis.sumFromCategoryBreakdown, groupCurrency, lang)})
              </span>
            </span>
          </div>
          <span className="tabular-data font-semibold px-2 py-0.5 rounded-[3px] bg-white border border-[#C4CBD4]">
            {t('dashboard.diff')} {formatCurrency(Math.abs(kpis.sumFromLedger - kpis.sumFromCategoryBreakdown), groupCurrency, lang)}
          </span>
        </div>
      )}

      {/* Main Executive CMS Dashboard Grid */}
      {kpis && (
        <div className="bg-[#F4F5F7] p-3 sm:p-4 space-y-3 min-h-[calc(100vh-88px)]">
          {/* Row 1: Hero Cash Position + 3 Statistical Tiles + Transaction Activity */}
          <KpiCards
            kpis={kpis}
            timeline={timeline}
            currency={groupCurrency}
            onFilterAnomalies={() => setActiveTab('ledger')}
          />

          {/* Row 1b: Cash Accounts Balance Strip */}
          {accountBalances.length > 0 && (
            <div className="bg-white border border-[#DFE3E8] rounded-[4px] px-4 py-3">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
                <div className="flex items-center gap-2">
                  <span className="label-sm">{t('accounts.title')}</span>
                  <span className="text-xs font-semibold tabular-data text-[#111827]">
                    &bull; {t('accounts.totalBalance')}: {formatCurrency(kpis.totalCashBalance || 0, groupCurrency, lang)}
                  </span>
                </div>
                <div className="flex items-center gap-1.5 flex-wrap">
                  {canEdit && (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          setTxModalInitial({
                            type: 'INCOME',
                            accountId: accountBalances.find((a) => a.isDefault === 1)?.id || accountBalances[0]?.id,
                            entryMode: 'LUMP_SUM',
                          })
                        }
                        className="px-2 py-0.5 rounded-[3px] bg-[#1F2937] text-white text-[11px] font-medium hover:bg-[#111827] transition-colors inline-flex items-center gap-1"
                      >
                        <i className="fa-solid fa-plus text-[9px]" />
                        <span>{t('accounts.cashInBtn')}</span>
                      </button>
                      {accountBalances.length >= 2 && (
                        <button
                          type="button"
                          onClick={() =>
                            setTxModalInitial({
                              type: 'TRANSFER',
                              accountId: accountBalances.find((a) => a.isDefault === 1)?.id || accountBalances[0]?.id,
                              entryMode: 'LUMP_SUM',
                            })
                          }
                          className="px-2 py-0.5 rounded-[3px] bg-white border border-[#C4CBD4] text-[#111827] text-[11px] font-medium hover:bg-[#ECEEF2] transition-colors inline-flex items-center gap-1"
                        >
                          <i className="fa-solid fa-right-left text-[9px]" />
                          <span>{t('accounts.transferBtn')}</span>
                        </button>
                      )}
                    </>
                  )}
                  {(kpis.pendingApprovalCount || 0) > 0 && (
                    <button
                      type="button"
                      onClick={() => setActiveTab('ledger')}
                      className="px-2 py-0.5 rounded-[3px] bg-[#F3F4F6] border border-[#C4CBD4] text-[#111827] text-[11px] font-semibold tabular-data hover:bg-[#ECEEF2] transition-colors"
                    >
                      {t('approval.pendingBanner', { count: kpis.pendingApprovalCount || 0 })}
                    </button>
                  )}
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                {accountBalances.map((acc) => {
                  const icon =
                    acc.accountType === 'BANK'
                      ? 'fa-solid fa-building-columns'
                      : acc.accountType === 'EWALLET'
                      ? 'fa-solid fa-mobile-screen-button'
                      : 'fa-solid fa-wallet';
                  return (
                    <div
                      key={acc.id}
                      className="px-3 py-2 rounded-[3px] border border-[#DFE3E8] bg-[#F7F8FA] flex items-center justify-between gap-2"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <div className="w-6 h-6 rounded-[3px] bg-white border border-[#DFE3E8] text-[#374151] flex items-center justify-center text-[11px] shrink-0">
                          <i className={icon} />
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-medium text-[#111827] truncate">{acc.name}</div>
                          <div className="text-[10px] text-[#6B7280] tabular-data truncate">
                            {acc.bankName ? `${acc.bankName} · ` : ''}
                            {acc.accountNumber || acc.accountType}
                            {acc.currency && acc.currency !== groupCurrency ? ` · ${acc.currency}` : ''}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <div className="text-xs font-semibold tabular-data text-[#111827]">
                          {formatCurrency(acc.currentBalance, groupCurrency, lang)}
                        </div>
                        {canEdit && (
                          <button
                            type="button"
                            onClick={() =>
                              setTxModalInitial({
                                type: 'INCOME',
                                accountId: acc.id,
                                currency: (acc.currency as CurrencyCode) || groupCurrency,
                                entryMode: 'LUMP_SUM',
                              })
                            }
                            title={t('accounts.cashInBtn')}
                            aria-label={`${t('accounts.cashInBtn')} ${acc.name}`}
                            className="w-5 h-5 rounded-[3px] border border-[#C4CBD4] bg-white hover:bg-[#ECEEF2] text-[#374151] flex items-center justify-center transition-colors"
                          >
                            <i className="fa-solid fa-plus text-[9px]" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Row 2: Category Distribution Donut & Program/Category/CashFlow Bar Analytics */}
          <SpendCharts
            categories={categories}
            programs={programs}
            timeline={timeline}
            totalExpense={kpis.totalExpense}
            currency={groupCurrency}
          />

          {/* Row 2b: Program & Pagu Anggaran Table */}
          {programs.length > 0 && (
            <ProgramBudgetTable programs={programs} currency={groupCurrency} />
          )}

          {/* Row 3: Category Breakdown Table (7 cols) + Top Expenses Panel (5 cols) */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-start">
            <div className="lg:col-span-7">
              <CategoryBreakdownTable categories={categories} totalExpense={kpis.totalExpense} currency={groupCurrency} />
            </div>
            <div className="lg:col-span-5">
              <TopExpensesPanel
                topExpenses={topExpenses}
                currency={groupCurrency}
                onOpenLedger={() => setActiveTab('ledger')}
              />
            </div>
          </div>
        </div>
      )}

      <TransactionModal
        isOpen={!!txModalInitial}
        onClose={() => setTxModalInitial(null)}
        onSubmit={handleQuickTxSubmit}
        categories={catData?.categories || []}
        programs={progData?.programs || []}
        fundingSources={fundData?.fundingSources || []}
        accounts={accountBalances}
        units={unitData?.units || ['Unit', 'Paket', 'Pcs']}
        currency={groupCurrency}
        initialValues={txModalInitial || undefined}
        onCreateCategory={
          canManage
            ? async (catName: string, txType?: 'EXPENSE' | 'INCOME') => {
                const res = await api.post<{ success: boolean; category: GroupCategory }>(
                  `/api/groups/${activeGroup.id}/categories`,
                  { name: catName, type: txType || 'EXPENSE', budgetAllocation: 0 }
                );
                queryClient.invalidateQueries({ queryKey: ['group-categories', activeGroup.id] });
                return res.category || null;
              }
            : undefined
        }
        onCreateProgram={
          canManage
            ? async (progName: string) => {
                const res = await api.post<{ success: boolean; program: GroupProgram }>(
                  `/api/groups/${activeGroup.id}/programs`,
                  { name: progName, budgetAllocation: 0 }
                );
                queryClient.invalidateQueries({ queryKey: ['group-programs', activeGroup.id] });
                return res.program || null;
              }
            : undefined
        }
        onCreateFundingSource={
          canManage
            ? async (fundName: string) => {
                const res = await api.post<{ success: boolean; fundingSource: FundingSource }>(
                  `/api/groups/${activeGroup.id}/funding-sources`,
                  { name: fundName, sourceType: 'DONOR' }
                );
                queryClient.invalidateQueries({ queryKey: ['group-funding-sources', activeGroup.id] });
                return res.fundingSource || null;
              }
            : undefined
        }
      />
    </div>
  );
};
