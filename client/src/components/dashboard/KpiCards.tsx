import React from 'react';
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';
import type { AnalyticsKpis, TimelineItem } from '../../types/index.js';
import { formatCurrency, formatDateIndo } from '../../utils/format.js';
import { useAppStore } from '../../store/useAppStore.js';
import { useTranslation } from '../../i18n/index.js';
import clsx from 'clsx';

export interface KpiCardsProps {
  kpis: AnalyticsKpis;
  timeline?: TimelineItem[];
  currency?: string;
  isMainGroup?: boolean;
  hideCashBalance?: boolean;
  onFilterAnomalies?: () => void;
}

export const KpiCards: React.FC<KpiCardsProps> = ({
  kpis,
  timeline = [],
  currency = 'IDR',
  isMainGroup = false,
  hideCashBalance = false,
  onFilterAnomalies,
}) => {
  const { setActiveTab } = useAppStore();
  const { t, lang } = useTranslation();

  const handleAnomalyClick = () => {
    setActiveTab('ledger');
    if (onFilterAnomalies) onFilterAnomalies();
  };

  const isReconciled = kpis.reconciliationStatus === 'OK - Sama';
  const hasAnomalies = kpis.needsReviewCount > 0;
  const isNegativeBalance = kpis.remainingBalance < 0;
  const hasBudget = kpis.budgetEffective > 0;
  const balanceStroke = isNegativeBalance ? '#C92A2A' : '#15803D';

  const balanceChartData = timeline.map((t) => ({
    date: t.date,
    value: hasBudget ? (t.runningBalance ?? 0) : (t.cumulativeExpense ?? t.expense),
  }));

  const countChartData = timeline.map((t) => ({
    date: t.date,
    count: t.count ?? 0,
  }));

  const BalanceTooltip = ({ active, payload, label }: any) => {
    if (active && payload && payload.length) {
      return (
        <div className="floating-overlay px-2.5 py-1.5 rounded-[3px] text-xs no-gradient">
          <div className="text-[11px] text-[#6B7280]">{formatDateIndo(label, lang)}</div>
          <div className="font-semibold text-[#111827] tabular-data">
            {formatCurrency(payload[0].value, currency, lang)}
          </div>
        </div>
      );
    }
    return null;
  };

  const CountTooltip = ({ active, payload, label }: any) => {
    if (active && payload && payload.length) {
      return (
        <div className="floating-overlay px-2.5 py-1.5 rounded-[3px] text-xs no-gradient">
          <div className="text-[11px] text-[#6B7280]">{formatDateIndo(label, lang)}</div>
          <div className="font-semibold text-[#111827] tabular-data">
            {t('kpi.txTooltipCount', { count: payload[0].value })}
          </div>
        </div>
      );
    }
    return null;
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
      {/* Col 1: Hero Cash Position Panel */}
      <div className="lg:col-span-5 bg-white border border-[#DFE3E8] rounded-[4px] p-4 flex flex-col justify-between">
        <div>
          <div className="flex items-center justify-between gap-2">
            <span className="label-sm">
              {isMainGroup ? t('group.mainBalanceLabel') : t('kpi.remainingBudget')}
            </span>
            <span className="text-xs font-medium tabular-data text-[#6B7280]">
              {t('kpi.remainingPct', { pct: kpis.remainingPercentage })}
            </span>
          </div>

          <div
            className={clsx(
              'text-2xl sm:text-[26px] font-semibold tabular-data tracking-tight mt-1',
              isNegativeBalance ? 'text-[#C92A2A]' : 'text-[#111827]'
            )}
          >
            {formatCurrency(kpis.remainingBalance, currency, lang)}
          </div>

          <div className="mt-2.5 pt-2.5 border-t border-[#ECEFF2] grid grid-cols-2 gap-3 text-xs">
            <div>
              <span className="text-[10px] font-semibold uppercase tracking-[0.04em] text-[#6B7280] block">
                {isMainGroup ? t('ledger.typeIncome') : t('kpi.budgetLimit')}
              </span>
              <span className="tabular-data font-semibold text-[#111827] mt-0.5 block">
                {formatCurrency(isMainGroup ? kpis.totalIncome : kpis.budgetEffective, currency, lang)}
              </span>
            </div>
            <div>
              <span className="text-[10px] font-semibold uppercase tracking-[0.04em] text-[#6B7280] block">
                {t('kpi.totalExpense')}
              </span>
              <span className="tabular-data font-semibold text-[#111827] mt-0.5 block">
                {formatCurrency(kpis.totalExpense, currency, lang)}{' '}
                <span className="text-[11px] font-normal text-[#6B7280]">
                  ({kpis.budgetUtilizationPct ?? 0}%)
                </span>
              </span>
            </div>
          </div>
        </div>

        {/* Embedded Cash Trajectory Area Sparkline */}
        <div className="h-24 w-full mt-3">
          {balanceChartData.length > 0 ? (
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={balanceChartData} margin={{ top: 4, right: 4, left: 4, bottom: 0 }}>
                <defs>
                  <linearGradient id="cmsBalanceGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={balanceStroke} stopOpacity={0.22} />
                    <stop offset="100%" stopColor={balanceStroke} stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <XAxis dataKey="date" hide />
                <YAxis domain={['auto', 'auto']} hide />
                <Tooltip content={<BalanceTooltip />} />
                <Area
                  type="monotone"
                  dataKey="value"
                  stroke={balanceStroke}
                  strokeWidth={1.75}
                  fill="url(#cmsBalanceGrad)"
                  isAnimationActive={false}
                />
              </AreaChart>
            </ResponsiveContainer>
          ) : (
            <div className="h-full flex items-center justify-center text-[11px] text-[#9CA3AF] border border-dashed border-[#ECEFF2] rounded-[3px]">
              {t('kpi.noBalanceHistory')}
            </div>
          )}
        </div>
      </div>

      {/* Col 2: 3 Stacked Statistical Tiles */}
      <div className="lg:col-span-3 flex flex-col gap-3">
        <div className="flex-1 bg-white border border-[#DFE3E8] rounded-[4px] px-4 py-3 flex flex-col justify-center">
          <span className="label-sm">{t('kpi.maxExpense')}</span>
          <div className="text-base sm:text-lg font-semibold tabular-data text-[#111827] mt-1">
            {formatCurrency(kpis.maxExpense ?? 0, currency, lang)}
          </div>
          <div className="text-[11px] text-[#6B7280] tabular-data mt-0.5">
            {t('kpi.minExpense', { amount: formatCurrency(kpis.minExpense ?? 0, currency, lang) })}
          </div>
        </div>

        <div className="flex-1 bg-white border border-[#DFE3E8] rounded-[4px] px-4 py-3 flex flex-col justify-center">
          <span className="label-sm">{t('kpi.avgExpense')}</span>
          <div className="text-base sm:text-lg font-semibold tabular-data text-[#111827] mt-1">
            {formatCurrency(kpis.avgExpense ?? 0, currency, lang)}
          </div>
          <div className="text-[11px] text-[#6B7280] tabular-data mt-0.5">
            {t('kpi.receiptCoverage', {
              pct: kpis.receiptCoveragePct ?? 0,
              count: kpis.receiptCount ?? 0,
              total: kpis.totalTransactions,
            })}
          </div>
        </div>

        <div
          onClick={hasAnomalies ? handleAnomalyClick : undefined}
          className={clsx(
            'flex-1 bg-white border rounded-[4px] px-4 py-3 flex flex-col justify-center transition-colors',
            hasAnomalies
              ? 'border-[#DFE3E8] hover:border-[#9CA3AF] cursor-pointer'
              : 'border-[#DFE3E8]'
          )}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="label-sm">{t('kpi.balanceStatus')}</span>
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#111827]">
              <span
                className={clsx(
                  'w-1.5 h-1.5 rounded-full shrink-0',
                  isReconciled ? 'bg-[#15803D]' : 'bg-[#C92A2A]'
                )}
              />
              <span>{isReconciled ? t('kpi.matched') : t('kpi.mismatch')}</span>
            </span>
          </div>
          <div className="mt-1.5 flex items-center justify-between text-xs">
            <span className="text-[#6B7280]">{t('kpi.needsReview')}</span>
            {hasAnomalies ? (
              <span className="font-semibold text-[#111827] tabular-data">
                {t('kpi.reviewAction', { count: kpis.needsReviewCount })}
              </span>
            ) : (
              <span className="text-[#15803D] font-medium">{t('kpi.allGood')}</span>
            )}
          </div>
        </div>
      </div>

      {/* Col 3: Transaction Activity Panel */}
      <div className="lg:col-span-4 bg-white border border-[#DFE3E8] rounded-[4px] p-4 flex flex-col justify-between">
        <div>
          <span className="label-sm">{t('kpi.txCount')}</span>
          <div className="flex items-baseline gap-2.5 mt-1">
            <span className="text-2xl sm:text-[26px] font-semibold tabular-data text-[#111827]">
              {kpis.totalTransactions}
            </span>
            <span className="text-xs text-[#6B7280] tabular-data">
              {hideCashBalance
                ? `${kpis.expenseCount ?? kpis.totalTransactions} ${t('ledger.typeExpense').toLowerCase()}`
                : t('kpi.outInSummary', {
                    outCount: kpis.expenseCount ?? kpis.totalTransactions,
                    inCount: kpis.incomeCount ?? 0,
                  })}
            </span>
          </div>
        </div>

        <div className="h-32 w-full mt-3">
          {countChartData.length > 0 ? (
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={countChartData} margin={{ top: 6, right: 6, left: 6, bottom: 0 }}>
                <defs>
                  <linearGradient id="cmsCountGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#334155" stopOpacity={0.2} />
                    <stop offset="100%" stopColor="#334155" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <XAxis
                  dataKey="date"
                  tickFormatter={(d) => formatDateIndo(d, lang)}
                  tick={{ fontSize: 10, fill: '#6B7280', fontFamily: 'IBM Plex Sans' }}
                  axisLine={{ stroke: '#ECEFF2' }}
                  tickLine={false}
                  minTickGap={24}
                />
                <YAxis allowDecimals={false} hide />
                <Tooltip content={<CountTooltip />} />
                <Area
                  type="monotone"
                  dataKey="count"
                  stroke="#334155"
                  strokeWidth={1.75}
                  fill="url(#cmsCountGrad)"
                  isAnimationActive={false}
                />
              </AreaChart>
            </ResponsiveContainer>
          ) : (
            <div className="h-full flex items-center justify-center text-[11px] text-[#9CA3AF] border border-dashed border-[#ECEFF2] rounded-[3px]">
              {t('kpi.noTxActivity')}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
