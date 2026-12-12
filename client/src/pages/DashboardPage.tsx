import React, { useState, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '../api/client.js';
import { useAppStore } from '../store/useAppStore.js';
import type { AnalyticsReport, FinancialGroup } from '../types/index.js';
import { KpiCards } from '../components/dashboard/KpiCards.js';
import { CategoryBreakdownTable } from '../components/dashboard/CategoryBreakdownTable.js';
import { ProgramBudgetTable } from '../components/dashboard/ProgramBudgetTable.js';
import { SpendCharts, TopExpensesPanel } from '../components/dashboard/SpendCharts.js';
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
  const { user, activeGroup, setActiveGroup, setActiveTab } = useAppStore();
  const { t, lang } = useTranslation();
  const [period, setPeriod] = useState<PeriodPreset>('ALL');

  const { data: groupsData } = useQuery<{ success: boolean; groups: FinancialGroup[] }>({
    queryKey: ['groups'],
    queryFn: () => api.get('/api/groups'),
    enabled: !!activeGroup && activeGroup.groupType === 'MAIN',
  });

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
  const isMainGroup = (data?.groupType || activeGroup.groupType) === 'MAIN';
  const hideCashBalance =
    Boolean(data?.kpis?.hideCashBalance) ||
    (activeGroup.groupType === 'SUB' && Boolean(activeGroup.parentId));
  const kpis = data?.kpis;
  const accountBalances = data?.accountBalances || [];
  const categories = data?.categoryBreakdown || [];
  const programs = data?.programBreakdown || [];
  const subGroups = data?.subGroupBreakdown || [];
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
            isMainGroup={isMainGroup}
            hideCashBalance={hideCashBalance}
            onFilterAnomalies={() => setActiveTab('ledger')}
          />

          {/* Row 1b: Cash Accounts Balance Strip (Hidden for Sub-Group users to preserve Main balance privacy) */}
          {!hideCashBalance && accountBalances.length > 0 && (
            <div className="bg-white border border-[#DFE3E8] rounded-[4px] px-4 py-3">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
                <div className="flex items-center gap-2">
                  <span className="label-sm">{t('accounts.title')}</span>
                  <span className="text-xs font-semibold tabular-data text-[#111827]">
                    &bull; {t('accounts.totalBalance')}: {formatCurrency(kpis.totalCashBalance || 0, groupCurrency, lang)}
                  </span>
                </div>
                <div className="flex items-center gap-1.5 flex-wrap">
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

          {/* Row 2b: Sub-Group Consolidation Table (MAIN) OR Program & Pagu Anggaran Table (SUB) */}
          {isMainGroup && subGroups.length > 0 && (
            <div className="bg-white border border-[#DFE3E8] rounded-[4px] overflow-hidden">
              <div className="px-4 py-2.5 border-b border-[#DFE3E8] bg-white flex items-center justify-between">
                <h2 className="text-xs font-semibold uppercase tracking-[0.04em] text-[#374151]">
                  {t('group.subGroupSummary')}
                </h2>
                <span className="text-xs text-[#6B7280] tabular-data">{subGroups.length}</span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="h-8 bg-[#F7F8FA] border-b border-[#DFE3E8]">
                      <th className="px-3 label-sm whitespace-nowrap">{t('group.typeSub')}</th>
                      <th className="px-3 text-right label-sm whitespace-nowrap">{t('programs.colBudget')}</th>
                      <th className="px-3 text-right label-sm whitespace-nowrap">{t('programs.colSpent')}</th>
                      <th className="px-3 text-right label-sm whitespace-nowrap">{t('programs.colRemaining')}</th>
                      <th className="px-3 text-right label-sm whitespace-nowrap">{t('programs.colUtil')}</th>
                      <th className="px-3 text-right label-sm whitespace-nowrap">{t('ledger.colAction')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {subGroups.map((sg) => {
                      const cap = sg.budgetLimit > 0 ? sg.budgetLimit : sg.totalAllocatedProgramBudget;
                      const targetGroup = groupsData?.groups?.find((g) => g.id === sg.id);
                      return (
                        <tr key={sg.id} className="h-9 border-b border-[#ECEFF2] last:border-b-0 hover:bg-[#F7F8FA] transition-colors">
                          <td className="px-3 font-medium text-[#111827]">
                            {sg.name}
                            <span className="ml-1.5 text-[11px] font-normal text-[#6B7280] tabular-data">
                              ({sg.txCount} tx)
                            </span>
                          </td>
                          <td className="px-3 text-right tabular-data text-[#374151]">
                            {formatCurrency(cap, groupCurrency, lang)}
                          </td>
                          <td className="px-3 text-right tabular-data font-medium text-[#111827]">
                            {formatCurrency(sg.totalExpense, groupCurrency, lang)}
                          </td>
                          <td className={clsx('px-3 text-right tabular-data font-semibold', sg.remainingBudget < 0 ? 'text-[#B91C1C]' : 'text-[#111827]')}>
                            {formatCurrency(sg.remainingBudget, groupCurrency, lang)}
                          </td>
                          <td className="px-3 text-right tabular-data text-[#4B5563]">{sg.utilizationPct}%</td>
                          <td className="px-3 text-right whitespace-nowrap">
                            {targetGroup && (
                              <button
                                type="button"
                                onClick={() => setActiveGroup(targetGroup)}
                                className="px-2 py-0.5 rounded-[3px] border border-[#C4CBD4] bg-white hover:bg-[#ECEEF2] text-[11px] font-medium text-[#111827]"
                              >
                                {t('group.openWorkspace')}
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {!isMainGroup && programs.length > 0 && (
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
    </div>
  );
};
