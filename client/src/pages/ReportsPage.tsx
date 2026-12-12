import React, { useState, useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { api } from '../api/client.js';
import { useAppStore } from '../store/useAppStore.js';
import type { FinancialReport } from '../types/index.js';
import { Button } from '../components/ui/Button.js';
import { TablePagination } from '../components/ui/TablePagination.js';
import { formatCurrency, formatCompactCurrency } from '../utils/format.js';
import { useTranslation } from '../i18n/index.js';
import clsx from 'clsx';

function shiftMonth(ym: string, delta: number): string {
  const [yStr, mStr] = ym.split('-');
  const d = new Date(Number(yStr), Number(mStr) - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export const ReportsPage: React.FC = () => {
  const { user, activeGroup, setActiveTab, brandName, organizationName } = useAppStore();
  const { t, lang } = useTranslation();
  const [selectedMonth, setSelectedMonth] = useState<string>('');
  const [isPrinting, setIsPrinting] = useState(false);

  // Pagination states
  const [accPage, setAccPage] = useState(0);
  const [accPageSize, setAccPageSize] = useState(5);
  const [budgetPage, setBudgetPage] = useState(0);
  const [budgetPageSize, setBudgetPageSize] = useState(5);
  const [topExpPage, setTopExpPage] = useState(0);
  const [topExpPageSize, setTopExpPageSize] = useState(5);

  useEffect(() => {
    setAccPage(0);
    setBudgetPage(0);
    setTopExpPage(0);
  }, [activeGroup?.id, selectedMonth]);

  useEffect(() => {
    const onBeforePrint = () => setIsPrinting(true);
    const onAfterPrint = () => setIsPrinting(false);
    window.addEventListener('beforeprint', onBeforePrint);
    window.addEventListener('afterprint', onAfterPrint);
    return () => {
      window.removeEventListener('beforeprint', onBeforePrint);
      window.removeEventListener('afterprint', onAfterPrint);
    };
  }, []);

  const { data, isLoading } = useQuery<{ success: boolean } & FinancialReport>({
    queryKey: ['reports', activeGroup?.id, selectedMonth],
    queryFn: () => {
      if (!activeGroup) return Promise.reject('No group');
      const qs = selectedMonth ? `?month=${encodeURIComponent(selectedMonth)}` : '';
      return api.get(`/api/groups/${activeGroup.id}/reports${qs}`);
    },
    enabled: !!activeGroup,
  });

  if (!activeGroup) {
    return (
      <div className="bg-[#F4F5F7] min-h-[calc(100vh-48px)] p-4 flex items-center justify-center">
        <div className="bg-white border border-[#DFE3E8] rounded-[4px] p-6 text-center max-w-sm w-full">
          <i className="fa-solid fa-file-lines text-2xl text-[#9CA3AF] mb-3" />
          <h3 className="text-sm font-semibold text-[#111827]">{t('common.noGroupActiveTitle')}</h3>
          <p className="text-[13px] text-[#6B7280] mt-1">{t('common.noGroupMemberDesc')}</p>
        </div>
      </div>
    );
  }

  if (isLoading || !data) {
    return (
      <div className="bg-[#F4F5F7] min-h-[calc(100vh-44px)] p-4 flex flex-col items-center justify-center text-[#6B7280]">
        <i className="fa-solid fa-circle-notch fa-spin text-xl mb-2 text-[#1F2937]" />
        <p className="text-xs font-medium">{t('common.loading')}</p>
      </div>
    );
  }

  const activePeriod = selectedMonth || data.period;
  const currency = data.currency || activeGroup.currency || 'IDR';
  const isMainGroup = (data.groupType || activeGroup.groupType) === 'MAIN';
  const hideCashBalance =
    Boolean(data.hideCashBalance) ||
    (activeGroup.groupType === 'SUB' && Boolean(activeGroup.parentId));
  const utilizationPct =
    data.budgetLimit > 0
      ? Number(((data.current.totalExpense / data.budgetLimit) * 100).toFixed(1))
      : 0;

  const accountTypeLabel = (type: string) => {
    switch (type) {
      case 'BANK':
        return t('accounts.typeBank');
      case 'EWALLET':
        return t('accounts.typeEwallet');
      case 'PETTY_CASH':
        return t('accounts.typePettyCash');
      default:
        return t('accounts.typeCash');
    }
  };

  const renderDeltaBadge = (pct: number | null) => {
    if (pct === null) {
      return <span className="text-[10px] text-[#6B7280] tabular-data">N/A</span>;
    }
    const isUp = pct > 0;
    return (
      <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold tabular-data px-1.5 py-0.5 rounded-[2px] bg-[#F3F4F6] text-[#374151] border border-[#DFE3E8]">
        {isUp ? '+' : ''}
        {pct}% MoM
      </span>
    );
  };

  // Paginated slices (bypassed during print)
  const visibleAccounts = isPrinting
    ? data.accountCashflow
    : data.accountCashflow.slice(accPage * accPageSize, (accPage + 1) * accPageSize);

  const visibleBudgetRows = isPrinting
    ? data.budgetVsActual
    : data.budgetVsActual.slice(budgetPage * budgetPageSize, (budgetPage + 1) * budgetPageSize);

  const visibleTopExpenses = isPrinting
    ? data.topExpenses
    : data.topExpenses.slice(topExpPage * topExpPageSize, (topExpPage + 1) * topExpPageSize);

  // Totals across all programs for Budget vs Actual tfoot
  const totalCatBudget = data.budgetVsActual.reduce((s, r) => s + r.budgetAllocation, 0);
  const totalCatActual = data.budgetVsActual.reduce((s, r) => s + r.actual, 0);
  const totalCatSettlement = data.budgetVsActual.reduce((s, r) => s + (r.settlementTotal || 0), 0);
  const totalCatPrev = data.budgetVsActual.reduce((s, r) => s + r.prevActual, 0);
  const totalCatVariance = totalCatBudget - totalCatActual + totalCatSettlement;
  const totalCatUtil =
    totalCatBudget > 0
      ? Number(((Math.max(0, totalCatActual - totalCatSettlement) / totalCatBudget) * 100).toFixed(1))
      : 0;

  return (
    <div className="flex flex-col">
      {/* Control Toolbar (Hidden on Print) */}
      <div className="no-print bg-[#F7F8FA] border-b border-[#DFE3E8] px-3 sm:px-4 py-2 flex flex-wrap items-center justify-between gap-2">
        <div className="w-full sm:w-auto flex items-center flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setSelectedMonth(shiftMonth(activePeriod, -1))}
            className="w-7 h-7 bg-white border border-[#C4CBD4] rounded-[3px] text-[#4B5563] hover:text-[#111827] hover:bg-[#ECEEF2] flex items-center justify-center text-xs"
            aria-label={t('reports.prevMonth')}
          >
            <i className="fa-solid fa-chevron-left text-[10px]" />
          </button>

          <input
            type="month"
            value={activePeriod}
            onChange={(e) => setSelectedMonth(e.target.value)}
            aria-label={t('reports.monthLabel')}
            className="input-base h-7 px-2 text-xs tabular-data"
          />

          <button
            type="button"
            onClick={() => setSelectedMonth(shiftMonth(activePeriod, 1))}
            className="w-7 h-7 bg-white border border-[#C4CBD4] rounded-[3px] text-[#4B5563] hover:text-[#111827] hover:bg-[#ECEEF2] flex items-center justify-center text-xs"
            aria-label="Next Month"
          >
            <i className="fa-solid fa-chevron-right text-[10px]" />
          </button>

          <span className="ml-1.5 inline-flex items-center gap-1.5 text-xs font-medium text-[#374151]">
            <i className={clsx('text-[11px]', data.isClosed ? 'fa-solid fa-lock text-[#111827]' : 'fa-solid fa-lock-open text-[#6B7280]')} />
            <span>{data.isClosed ? t('periods.statusClosed') : t('periods.statusOpen')}</span>
          </span>
        </div>

        <div className="w-full sm:w-auto flex items-center justify-between sm:justify-end gap-1.5">
          <Button
            variant="ghost"
            size="sm"
            onClick={() =>
              (window.location.href = `/api/groups/${activeGroup.id}/reports/export?month=${encodeURIComponent(activePeriod)}`)
            }
            icon="fa-solid fa-file-excel"
          >
            {t('common.exportExcelShort')}
          </Button>
          <Button
            variant="primary"
            size="sm"
            onClick={() => window.print()}
            icon="fa-solid fa-print"
          >
            {t('reports.printPdf')}
          </Button>
        </div>
      </div>

      {/* Report Body */}
      <div className="bg-[#F4F5F7] print-reset-pad p-3 sm:p-4 space-y-3 min-h-[calc(100vh-88px)]">
        {/* Print-only Formal Letterhead */}
        <div className="hidden print-only border-b-2 border-[#111827] pb-3 mb-4">
          <div className="flex items-baseline justify-between">
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]">
                {brandName}
                {organizationName ? ` ${t('brand.forPrefix')} ${organizationName}` : ''} &bull;{' '}
                {t('nav.reportsTitle')}
              </div>
              <h2 className="text-lg font-bold text-[#111827]">{data.groupName}</h2>
            </div>
            <div className="text-right text-xs text-[#374151] tabular-data">
              <div className="font-semibold">
                {t('periods.colPeriod')}: {data.period} &bull; {currency}
              </div>
              <div>
                {t('reports.preparedBy')}: {user?.name || '-'}
              </div>
              <div className="text-[10px] text-[#6B7280]">
                {t('reports.generatedAt')}: {new Date(data.generatedAt).toLocaleString(lang === 'en' ? 'en-US' : 'id-ID')}
              </div>
            </div>
          </div>
        </div>

        {/* Row 1: MoM Executive Tiles */}
        <div className={clsx('grid gap-3', hideCashBalance ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-2 lg:grid-cols-4')}>
          <div className="bg-white border border-[#DFE3E8] rounded-[4px] px-4 py-3 print-card">
            <div className="flex items-center justify-between gap-2">
              <span className="label-sm">{t('kpi.totalExpense')}</span>
              {renderDeltaBadge(data.delta.expensePct)}
            </div>
            <div className="text-lg sm:text-xl font-semibold tabular-data text-[#111827] mt-1">
              {formatCurrency(data.current.totalExpense, currency, lang)}
            </div>
            <div className="text-[11px] text-[#6B7280] tabular-data mt-0.5">
              {t('reports.prevMonth')}: {formatCurrency(data.previous.totalExpense, currency, lang)}
            </div>
          </div>

          {!hideCashBalance && (
            <div className="bg-white border border-[#DFE3E8] rounded-[4px] px-4 py-3 print-card">
              <div className="flex items-center justify-between gap-2">
                <span className="label-sm">{t('ledger.typeIncome')}</span>
                {renderDeltaBadge(data.delta.incomePct)}
              </div>
              <div className="text-lg sm:text-xl font-semibold tabular-data text-[#111827] mt-1">
                {formatCurrency(data.current.totalIncome, currency, lang)}
              </div>
              <div className="text-[11px] text-[#6B7280] tabular-data mt-0.5">
                {t('reports.prevMonth')}: {formatCurrency(data.previous.totalIncome, currency, lang)}
              </div>
            </div>
          )}

          {!hideCashBalance && (
            <div className="bg-white border border-[#DFE3E8] rounded-[4px] px-4 py-3 print-card">
              <span className="label-sm">{t('reports.netCashflow')}</span>
              <div className="text-lg sm:text-xl font-semibold tabular-data text-[#111827] mt-1">
                {formatCurrency(data.current.netCashflow, currency, lang)}
              </div>
              <div className="text-[11px] text-[#6B7280] tabular-data mt-0.5">
                {t('reports.prevMonth')}: {formatCurrency(data.previous.netCashflow, currency, lang)}
              </div>
            </div>
          )}

          <div className="bg-white border border-[#DFE3E8] rounded-[4px] px-4 py-3 print-card">
            <span className="label-sm">{t('reports.budgetUtilization')}</span>
            <div className="text-lg sm:text-xl font-semibold tabular-data text-[#111827] mt-1">
              {data.budgetLimit > 0 ? `${utilizationPct}%` : '-'}
            </div>
            <div className="text-[11px] text-[#6B7280] tabular-data mt-0.5">
              {t('kpi.budgetLimit')}: {formatCurrency(data.budgetLimit, currency, lang)}
            </div>
          </div>
        </div>

        {/* Row 2: Balanced 12-Col Split — Cash Flow by Account (7 cols, hidden for Sub-Group) + 6-Month Trend */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-stretch">
          {!hideCashBalance && (
            <div className="lg:col-span-7 bg-white border border-[#DFE3E8] rounded-[4px] overflow-hidden flex flex-col print-card">
            <div className="px-4 py-2.5 border-b border-[#DFE3E8] bg-white flex items-center justify-between shrink-0">
              <h3 className="text-xs font-semibold text-[#374151] uppercase tracking-[0.04em]">
                {t('reports.accountCashflowTitle')}
              </h3>
              <span className="text-xs text-[#6B7280] tabular-data">{data.period}</span>
            </div>
            <div className="overflow-x-auto flex-1">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="h-8 bg-[#F7F8FA] border-b border-[#DFE3E8]">
                    <th className="px-3 label-sm whitespace-nowrap">{t('accounts.colName')}</th>
                    <th className="px-3 label-sm whitespace-nowrap">{t('accounts.colType')}</th>
                    <th className="px-3 text-right label-sm whitespace-nowrap">{t('reports.colOpening')}</th>
                    <th className="px-3 text-right label-sm whitespace-nowrap">{t('reports.colInflow')}</th>
                    <th className="px-3 text-right label-sm whitespace-nowrap">{t('reports.colOutflow')}</th>
                    <th className="px-3 text-right label-sm whitespace-nowrap">{t('reports.colTransferNet')}</th>
                    <th className="px-3 text-right label-sm whitespace-nowrap">{t('reports.colClosing')}</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleAccounts.map((acc) => {
                    const netTransfer = acc.transferIn - acc.transferOut;
                    return (
                      <tr key={acc.id} className="h-9 border-b border-[#ECEFF2] last:border-b-0 hover:bg-[#F7F8FA] transition-colors">
                        <td className="px-3 font-medium text-[#111827] whitespace-nowrap">
                          {acc.name}
                          {acc.bankName && (
                            <span className="ml-1.5 text-[11px] font-normal text-[#4B5563]">
                              &bull; {acc.bankName}
                            </span>
                          )}
                          {acc.accountNumber && (
                            <span className="ml-1.5 text-[11px] text-[#6B7280] tabular-data">
                              ({acc.accountNumber})
                            </span>
                          )}
                        </td>
                        <td className="px-3 text-[#4B5563] whitespace-nowrap">{accountTypeLabel(acc.accountType)}</td>
                        <td className="px-3 text-right tabular-data text-[#374151]">
                          {formatCurrency(acc.openingBalance, currency, lang)}
                        </td>
                        <td className="px-3 text-right tabular-data text-[#374151]">
                          {formatCurrency(acc.inflow, currency, lang)}
                        </td>
                        <td className="px-3 text-right tabular-data text-[#374151]">
                          {formatCurrency(acc.outflow, currency, lang)}
                        </td>
                        <td className="px-3 text-right tabular-data text-[#4B5563]">
                          {netTransfer >= 0 ? `+${formatCurrency(netTransfer, currency, lang)}` : formatCurrency(netTransfer, currency, lang)}
                        </td>
                        <td className="px-3 text-right tabular-data font-semibold text-[#111827]">
                          {formatCurrency(acc.closingBalance, currency, lang)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {data.accountCashflow.length > 5 && (
              <TablePagination
                className="mt-auto"
                totalItems={data.accountCashflow.length}
                pageIndex={accPage}
                pageSize={accPageSize}
                onPageChange={setAccPage}
                onPageSizeChange={setAccPageSize}
              />
            )}
            </div>
          )}

          <div className={clsx(hideCashBalance ? 'lg:col-span-12' : 'lg:col-span-5', 'bg-white border border-[#DFE3E8] rounded-[4px] overflow-hidden flex flex-col print-card')}>
            <div className="px-4 py-2.5 border-b border-[#DFE3E8] bg-white flex items-center justify-between shrink-0">
              <h3 className="text-xs font-semibold text-[#374151] uppercase tracking-[0.04em]">
                {t('reports.trendTitle')}
              </h3>
              <div className="flex items-center gap-3 text-[11px] text-[#6B7280]">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-[1px] bg-[#9CA3AF]" />
                  <span>{t('ledger.typeIncome')}</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-[1px] bg-[#1F2937]" />
                  <span>{t('ledger.typeExpense')}</span>
                </span>
              </div>
            </div>
            <div className="p-3 flex-1 flex flex-col justify-center">
              <div className="h-48 no-print">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.monthlyTrend} margin={{ top: 6, right: 6, left: -12, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#ECEFF2" vertical={false} />
                    <XAxis dataKey="period" tick={{ fontSize: 10, fill: '#6B7280' }} />
                    <YAxis
                      tick={{ fontSize: 10, fill: '#6B7280' }}
                      tickFormatter={(v) => formatCompactCurrency(Number(v), currency, lang)}
                    />
                    <Tooltip
                      formatter={(value: any) => formatCurrency(Number(value), currency, lang)}
                      contentStyle={{ fontSize: 11, borderRadius: 3, borderColor: '#C4CBD4' }}
                    />
                    <Bar dataKey="income" name={t('ledger.typeIncome')} fill="#9CA3AF" radius={[2, 2, 0, 0]} />
                    <Bar dataKey="expense" name={t('ledger.typeExpense')} fill="#1F2937" radius={[2, 2, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
              {/* Numeric Trend Table (Print Only — avoids duplicate clutter on screen) */}
              <div className="hidden print-only overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="h-8 bg-[#F7F8FA] border-b border-[#DFE3E8]">
                      <th className="px-3 label-sm whitespace-nowrap">{t('periods.colPeriod')}</th>
                      <th className="px-3 text-right label-sm whitespace-nowrap">{t('reports.colInflow')}</th>
                      <th className="px-3 text-right label-sm whitespace-nowrap">{t('reports.colOutflow')}</th>
                    </tr>
                  </thead>
                  <tbody className="tabular-data">
                    {data.monthlyTrend.map((m) => (
                      <tr key={m.period} className="h-8 border-b border-[#ECEFF2] last:border-b-0">
                        <td className="px-3 font-medium text-[#111827]">{m.period}</td>
                        <td className="px-3 text-right text-[#374151]">{formatCurrency(m.income, currency, lang)}</td>
                        <td className="px-3 text-right text-[#111827]">{formatCurrency(m.expense, currency, lang)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>

        {/* Row 3: Full-Width Program / Sub-Group Budget vs Actual Table (Paginated) */}
        <div className="bg-white border border-[#DFE3E8] rounded-[4px] overflow-hidden print-card">
          <div className="px-4 py-2.5 border-b border-[#DFE3E8] bg-white flex items-center justify-between">
            <h3 className="text-xs font-semibold text-[#374151] uppercase tracking-[0.04em]">
              {isMainGroup ? t('group.subReportTitle') : t('reports.budgetVsActualTitle')}
            </h3>
            <span className="text-xs text-[#6B7280] tabular-data">{data.period}</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="h-8 bg-[#F7F8FA] border-b border-[#DFE3E8]">
                  <th className="px-3 label-sm whitespace-nowrap">{t('programs.colProgram')}</th>
                  <th className="px-3 text-right label-sm whitespace-nowrap">{t('programs.colBudget')}</th>
                  <th className="px-3 text-right label-sm whitespace-nowrap">{t('reports.colActual')}</th>
                  <th className="px-3 text-right label-sm whitespace-nowrap">{t('reports.colPrev')}</th>
                  <th className="px-3 text-right label-sm whitespace-nowrap">{t('programs.colRemaining')}</th>
                  <th className="px-3 text-right label-sm whitespace-nowrap">{t('reports.colUtil')}</th>
                </tr>
              </thead>
              <tbody>
                {visibleBudgetRows.map((row) => {
                  const isNegative = row.variance < 0;
                  return (
                    <tr key={row.id || 'unassigned'} className="h-9 border-b border-[#ECEFF2] last:border-b-0 hover:bg-[#F7F8FA] transition-colors">
                      <td className="px-3 font-medium text-[#111827]">{row.name}</td>
                      <td className="px-3 text-right tabular-data text-[#4B5563]">
                        {formatCurrency(row.budgetAllocation, currency, lang)}
                      </td>
                      <td className="px-3 text-right tabular-data font-medium text-[#111827]">
                        <div>{formatCurrency(row.actual, currency, lang)}</div>
                        {(row.settlementTotal || 0) > 0 && (
                          <div className="text-[10px] font-normal text-[#6B7280]">
                            {t('programs.settledNote', {
                              amount: formatCurrency(row.settlementTotal || 0, currency, lang),
                            })}
                          </div>
                        )}
                      </td>
                      <td className="px-3 text-right tabular-data text-[#6B7280]">
                        {formatCurrency(row.prevActual, currency, lang)}
                      </td>
                      <td className={clsx('px-3 text-right tabular-data font-medium', isNegative ? 'text-[#B91C1C]' : 'text-[#111827]')}>
                        {formatCurrency(row.variance, currency, lang)}
                      </td>
                      <td className="px-3 text-right tabular-data text-[#374151]">
                        {row.budgetAllocation > 0 ? `${row.utilizationPct}%` : '-'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="h-9 bg-[#F7F8FA] border-t border-[#DFE3E8] font-semibold text-[#111827]">
                  <td className="px-3 uppercase tracking-wider text-[11px]">{t('breakdown.total')}</td>
                  <td className="px-3 text-right tabular-data text-xs text-[#4B5563]">
                    {formatCurrency(totalCatBudget, currency, lang)}
                  </td>
                  <td className="px-3 text-right tabular-data text-xs">{formatCurrency(totalCatActual, currency, lang)}</td>
                  <td className="px-3 text-right tabular-data text-xs text-[#6B7280]">
                    {formatCurrency(totalCatPrev, currency, lang)}
                  </td>
                  <td className={clsx('px-3 text-right tabular-data text-xs', totalCatVariance < 0 ? 'text-[#B91C1C]' : 'text-[#111827]')}>
                    {formatCurrency(totalCatVariance, currency, lang)}
                  </td>
                  <td className="px-3 text-right tabular-data text-xs">
                    {totalCatBudget > 0 ? `${totalCatUtil}%` : '-'}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
          <TablePagination
            totalItems={data.budgetVsActual.length}
            pageIndex={budgetPage}
            pageSize={budgetPageSize}
            onPageChange={setBudgetPage}
            onPageSizeChange={setBudgetPageSize}
          />
        </div>

        {/* Row 3b: Funding Source Summary */}
        {data.fundingSourceSummary && data.fundingSourceSummary.length > 0 && (
          <div className="bg-white border border-[#DFE3E8] rounded-[4px] overflow-hidden print-card">
            <div className="px-4 py-2.5 border-b border-[#DFE3E8] bg-white flex items-center justify-between">
              <h3 className="text-xs font-semibold text-[#374151] uppercase tracking-[0.04em]">
                {t('funding.reportTitle')}
              </h3>
              <span className="text-xs text-[#6B7280] tabular-data">{data.period}</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="h-8 bg-[#F7F8FA] border-b border-[#DFE3E8]">
                    <th className="px-3 label-sm whitespace-nowrap">{t('funding.colSource')}</th>
                    <th className="px-3 label-sm whitespace-nowrap">{t('funding.colType')}</th>
                    <th className="px-3 text-right label-sm whitespace-nowrap">{t('accounts.colIn')}</th>
                    <th className="px-3 text-right label-sm whitespace-nowrap">{t('accounts.colOut')}</th>
                    <th className="px-3 text-right label-sm whitespace-nowrap">{t('breakdown.colTx')}</th>
                  </tr>
                </thead>
                <tbody>
                  {data.fundingSourceSummary.map((fs) => (
                    <tr key={fs.id} className="h-9 border-b border-[#ECEFF2] last:border-b-0 hover:bg-[#F7F8FA] transition-colors">
                      <td className="px-3 font-medium text-[#111827]">{fs.name}</td>
                      <td className="px-3 text-[#4B5563] whitespace-nowrap">{t(`funding.type${fs.sourceType}` as any)}</td>
                      <td className="px-3 text-right tabular-data text-[#15803D] font-medium">
                        {formatCurrency(fs.inflow, currency, lang)}
                      </td>
                      <td className="px-3 text-right tabular-data text-[#111827]">
                        {formatCurrency(fs.outflow, currency, lang)}
                      </td>
                      <td className="px-3 text-right tabular-data text-[#4B5563]">{fs.txCount}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Row 4: Full-Width Top Expenses Table (Paginated) */}
        <div className="bg-white border border-[#DFE3E8] rounded-[4px] overflow-hidden print-card">
          <div className="px-4 py-2.5 border-b border-[#DFE3E8] bg-white flex items-center justify-between">
            <h3 className="text-xs font-semibold text-[#374151] uppercase tracking-[0.04em]">
              {t('reports.topExpensesTitle')}
            </h3>
            <button
              type="button"
              onClick={() => setActiveTab('ledger')}
              className="no-print text-xs font-medium text-[#374151] hover:text-[#111827] hover:underline"
            >
              {t('dashboard.openLedger')}
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="h-8 bg-[#F7F8FA] border-b border-[#DFE3E8]">
                  <th className="px-3 w-10 text-center label-sm whitespace-nowrap">#</th>
                  <th className="px-3 label-sm whitespace-nowrap">{t('ledger.colDate')}</th>
                  <th className="px-3 label-sm whitespace-nowrap">{t('ledger.colDesc')}</th>
                  <th className="px-3 label-sm whitespace-nowrap">{t('ledger.colCategory')}</th>
                  <th className="px-3 text-right label-sm whitespace-nowrap">{t('ledger.colTotal')}</th>
                </tr>
              </thead>
              <tbody>
                {visibleTopExpenses.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-xs text-[#6B7280]">
                      {t('charts.noExpensePeriod')}
                    </td>
                  </tr>
                ) : (
                  visibleTopExpenses.map((item, idx) => (
                    <tr key={item.id} className="h-9 border-b border-[#ECEFF2] last:border-b-0 hover:bg-[#F7F8FA] transition-colors">
                      <td className="px-3 text-center tabular-data text-[#6B7280]">
                        {(isPrinting ? 0 : topExpPage * topExpPageSize) + idx + 1}
                      </td>
                      <td className="px-3 tabular-data text-[#374151] whitespace-nowrap">{item.txDate}</td>
                      <td className="px-3 font-medium text-[#111827]">
                        <div>{item.description}</div>
                        {item.conversionNote && (
                          <div className="text-[10px] font-normal text-[#6B7280] tabular-data">
                            {item.conversionNote}
                          </div>
                        )}
                      </td>
                      <td className="px-3 text-[#4B5563] whitespace-nowrap">
                        {item.categoryName}
                        {item.programName && (
                          <span className="ml-1.5 text-[11px] text-[#6B7280]">&bull; {item.programName}</span>
                        )}
                      </td>
                      <td className="px-3 text-right tabular-data font-semibold text-[#111827] whitespace-nowrap">
                        {formatCurrency(item.totalPrice, currency, lang)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          <TablePagination
            totalItems={data.topExpenses.length}
            pageIndex={topExpPage}
            pageSize={topExpPageSize}
            onPageChange={setTopExpPage}
            onPageSizeChange={setTopExpPageSize}
          />
        </div>
      </div>
    </div>
  );
};
