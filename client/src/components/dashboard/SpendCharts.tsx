import React, { useState } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
  Legend,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import type { CategoryBreakdownItem, ProgramBreakdownItem, TimelineItem, TopExpenseItem } from '../../types/index.js';
import { formatCurrency, formatCompactCurrency, formatDateIndo } from '../../utils/format.js';
import { Badge } from '../ui/Badge.js';
import { useTranslation } from '../../i18n/index.js';
import clsx from 'clsx';

const CHART_PALETTE = [
  '#2C5282',
  '#4A7C59',
  '#64748B',
  '#B7791F',
  '#6B5B95',
  '#2B6CB0',
  '#4A5568',
  '#9B2C2C',
];

export interface SpendChartsProps {
  categories: CategoryBreakdownItem[];
  programs?: ProgramBreakdownItem[];
  timeline: TimelineItem[];
  totalExpense: number;
  currency?: string;
}

export const SpendCharts: React.FC<SpendChartsProps> = ({
  categories,
  programs = [],
  timeline,
  totalExpense,
  currency = 'IDR',
}) => {
  const hasPrograms = programs.some((p) => p.budgetAllocation > 0 || p.expenseTotal > 0);
  const [barMode, setBarMode] = useState<'PROGRAM' | 'CATEGORY' | 'CASHFLOW'>(
    hasPrograms ? 'PROGRAM' : 'CATEGORY'
  );
  const { t, lang } = useTranslation();

  const activeCategories = [...categories]
    .filter((c) => c.total > 0)
    .sort((a, b) => b.total - a.total);

  const topBarCategories = activeCategories.slice(0, 7);
  const topBarPrograms = [...programs]
    .filter((p) => p.budgetAllocation > 0 || p.expenseTotal > 0)
    .sort((a, b) => b.expenseTotal - a.expenseTotal)
    .slice(0, 7);
  const hasProgramBudgets = topBarPrograms.some((p) => p.budgetAllocation > 0);

  const DonutTooltip = ({ active, payload }: any) => {
    if (active && payload && payload.length) {
      const data = payload[0].payload;
      return (
        <div className="floating-overlay p-2.5 rounded-[3px] text-xs no-gradient">
          <div className="font-semibold text-[#111827]">{data.name}</div>
          <div className="font-semibold text-[#111827] tabular-data mt-0.5">
            {formatCurrency(data.total, currency, lang)}
          </div>
          <div className="text-[#6B7280] text-[11px] mt-0.5 tabular-data">
            {t('kpi.txTooltipCount', { count: data.count })} ({data.percentage}%)
          </div>
        </div>
      );
    }
    return null;
  };

  const BarTooltip = ({ active, payload, label }: any) => {
    if (active && payload && payload.length) {
      return (
        <div className="floating-overlay p-2.5 rounded-[3px] text-xs no-gradient">
          <div className="font-semibold text-[#111827] mb-1">
            {barMode === 'CASHFLOW' ? formatDateIndo(label, lang) : label}
          </div>
          {payload.map((p: any, i: number) => (
            <div key={i} className="flex items-center justify-between gap-3 text-[#374151]">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full" style={{ backgroundColor: p.color }} />
                <span>{p.name}</span>
              </span>
              <span className="font-semibold tabular-data text-[#111827]">
                {formatCurrency(p.value, currency, lang)}
              </span>
            </div>
          ))}
        </div>
      );
    }
    return null;
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
      {/* Left: Category Distribution Donut + Legend */}
      <div className="lg:col-span-5 bg-white border border-[#DFE3E8] rounded-[4px] p-4 flex flex-col">
        <div className="flex items-center justify-between pb-2.5 mb-3 border-b border-[#ECEFF2]">
          <h3 className="text-xs font-semibold uppercase tracking-[0.04em] text-[#374151]">
            {t('charts.distTitle')}
          </h3>
          <span className="text-[11px] text-[#6B7280] tabular-data">
            {t('charts.activeCats', { count: activeCategories.length })}
          </span>
        </div>

        {activeCategories.length > 0 ? (
          <div className="flex flex-col sm:flex-row items-center gap-4 flex-1">
            <div className="relative w-48 h-48 shrink-0">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={activeCategories}
                    dataKey="total"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius="58%"
                    outerRadius="86%"
                    paddingAngle={1.5}
                    isAnimationActive={false}
                  >
                    {activeCategories.map((entry, idx) => (
                      <Cell
                        key={entry.id || `cat-${idx}`}
                        fill={CHART_PALETTE[idx % CHART_PALETTE.length]}
                        stroke="#FFFFFF"
                        strokeWidth={1}
                      />
                    ))}
                  </Pie>
                  <Tooltip content={<DonutTooltip />} />
                </PieChart>
              </ResponsiveContainer>
              <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none px-4 text-center">
                <span className="text-[10px] uppercase tracking-wider text-[#6B7280] font-semibold">
                  {t('charts.centerExpense')}
                </span>
                <span className="text-sm font-semibold text-[#111827] tabular-data leading-tight mt-0.5">
                  {formatCompactCurrency(totalExpense, currency, lang)}
                </span>
              </div>
            </div>

            {/* Clean Legend */}
            <div className="flex-1 w-full space-y-1.5 max-h-48 overflow-y-auto pr-1">
              {activeCategories.map((cat, idx) => (
                <div
                  key={cat.id || `leg-${idx}`}
                  className="flex items-center justify-between gap-2 text-xs py-0.5"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-2.5 h-2.5 rounded-[2px] shrink-0"
                      style={{ backgroundColor: CHART_PALETTE[idx % CHART_PALETTE.length] }}
                    />
                    <span className="text-[#374151] truncate" title={cat.name}>
                      {cat.name}
                    </span>
                  </div>
                  <span className="tabular-data font-medium text-[#111827] shrink-0">
                    {cat.percentage}%
                  </span>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div className="h-48 flex items-center justify-center text-xs text-[#6B7280]">
            {t('charts.noExpensePeriod')}
          </div>
        )}
      </div>

      {/* Right: Bar Analytics (Per Kategori vs Arus Kas Harian) */}
      <div className="lg:col-span-7 bg-white border border-[#DFE3E8] rounded-[4px] p-4 flex flex-col">
        <div className="flex items-center justify-between gap-2 pb-2.5 mb-3 border-b border-[#ECEFF2]">
          <h3 className="text-xs font-semibold uppercase tracking-[0.04em] text-[#374151]">
            {barMode === 'PROGRAM'
              ? t('programs.chartTitle')
              : barMode === 'CATEGORY'
                ? t('charts.catSummaryTitle')
                : t('charts.cashflowDailyTitle')}
          </h3>

          <div className="inline-flex items-center bg-[#F7F8FA] p-0.5 rounded-[3px] border border-[#DFE3E8] text-[11px]">
            {hasPrograms && (
              <button
                type="button"
                onClick={() => setBarMode('PROGRAM')}
                className={clsx(
                  'px-2 py-0.5 rounded-[2px] font-medium transition-colors',
                  barMode === 'PROGRAM'
                    ? 'bg-white text-[#111827] font-semibold shadow-2xs'
                    : 'text-[#6B7280] hover:text-[#111827]'
                )}
              >
                {t('programs.chartTab')}
              </button>
            )}
            <button
              type="button"
              onClick={() => setBarMode('CATEGORY')}
              className={clsx(
                'px-2 py-0.5 rounded-[2px] font-medium transition-colors',
                barMode === 'CATEGORY'
                  ? 'bg-white text-[#111827] font-semibold shadow-2xs'
                  : 'text-[#6B7280] hover:text-[#111827]'
              )}
            >
              {t('charts.tabCategory')}
            </button>
            <button
              type="button"
              onClick={() => setBarMode('CASHFLOW')}
              className={clsx(
                'px-2 py-0.5 rounded-[2px] font-medium transition-colors',
                barMode === 'CASHFLOW'
                  ? 'bg-white text-[#111827] font-semibold shadow-2xs'
                  : 'text-[#6B7280] hover:text-[#111827]'
              )}
            >
              {t('charts.tabCashflow')}
            </button>
          </div>
        </div>

        <div className="h-52 w-full">
          {barMode === 'PROGRAM' ? (
            topBarPrograms.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={topBarPrograms} margin={{ top: 6, right: 12, left: 6, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#ECEFF2" />
                  <XAxis
                    dataKey="name"
                    tick={{ fontSize: 10, fill: '#4B5563', fontFamily: 'IBM Plex Sans' }}
                    axisLine={{ stroke: '#DFE3E8' }}
                    tickLine={false}
                    interval={0}
                    tickFormatter={(v: string) => (v.length > 12 ? `${v.slice(0, 11)}…` : v)}
                  />
                  <YAxis
                    tickFormatter={(val) => formatCompactCurrency(val, currency, lang)}
                    tick={{ fontSize: 10, fill: '#6B7280', fontFamily: 'IBM Plex Sans' }}
                    axisLine={false}
                    tickLine={false}
                    width={64}
                  />
                  <Tooltip content={<BarTooltip />} />
                  <Legend wrapperStyle={{ fontSize: 11, fontFamily: 'IBM Plex Sans' }} />
                  <Bar
                    dataKey="expenseTotal"
                    name={t('charts.expense')}
                    fill="#2C5282"
                    radius={[2, 2, 0, 0]}
                    barSize={24}
                    isAnimationActive={false}
                  />
                  {hasProgramBudgets && (
                    <Bar
                      dataKey="budgetAllocation"
                      name={t('programs.colBudget')}
                      fill="#CBD5E1"
                      radius={[2, 2, 0, 0]}
                      barSize={24}
                      isAnimationActive={false}
                    />
                  )}
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center text-xs text-[#6B7280]">
                {t('charts.noExpense')}
              </div>
            )
          ) : barMode === 'CATEGORY' ? (
            topBarCategories.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={topBarCategories} margin={{ top: 6, right: 12, left: 6, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#ECEFF2" />
                  <XAxis
                    dataKey="name"
                    tick={{ fontSize: 10, fill: '#4B5563', fontFamily: 'IBM Plex Sans' }}
                    axisLine={{ stroke: '#DFE3E8' }}
                    tickLine={false}
                    interval={0}
                    tickFormatter={(v: string) => (v.length > 12 ? `${v.slice(0, 11)}…` : v)}
                  />
                  <YAxis
                    tickFormatter={(val) => formatCompactCurrency(val, currency, lang)}
                    tick={{ fontSize: 10, fill: '#6B7280', fontFamily: 'IBM Plex Sans' }}
                    axisLine={false}
                    tickLine={false}
                    width={64}
                  />
                  <Tooltip content={<BarTooltip />} />
                  <Legend wrapperStyle={{ fontSize: 11, fontFamily: 'IBM Plex Sans' }} />
                  <Bar
                    dataKey="total"
                    name={t('charts.expense')}
                    fill="#2C5282"
                    radius={[2, 2, 0, 0]}
                    barSize={26}
                    isAnimationActive={false}
                  />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center text-xs text-[#6B7280]">
                {t('charts.noExpense')}
              </div>
            )
          ) : timeline.length > 0 ? (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={timeline} margin={{ top: 6, right: 12, left: 6, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#ECEFF2" />
                <XAxis
                  dataKey="date"
                  tickFormatter={(d) => formatDateIndo(d, lang)}
                  tick={{ fontSize: 10, fill: '#6B7280', fontFamily: 'IBM Plex Sans' }}
                  axisLine={{ stroke: '#DFE3E8' }}
                  tickLine={false}
                />
                <YAxis
                  tickFormatter={(val) => formatCompactCurrency(val, currency, lang)}
                  tick={{ fontSize: 10, fill: '#6B7280', fontFamily: 'IBM Plex Sans' }}
                  axisLine={false}
                  tickLine={false}
                  width={64}
                />
                <Tooltip content={<BarTooltip />} />
                <Legend wrapperStyle={{ fontSize: 11, fontFamily: 'IBM Plex Sans' }} />
                <Bar
                  dataKey="expense"
                  name={t('charts.expense')}
                  fill="#1F2937"
                  radius={[2, 2, 0, 0]}
                  barSize={18}
                  isAnimationActive={false}
                />
                <Bar
                  dataKey="income"
                  name={t('charts.income')}
                  fill="#15803D"
                  radius={[2, 2, 0, 0]}
                  barSize={18}
                  isAnimationActive={false}
                />
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <div className="h-full flex items-center justify-center text-xs text-[#6B7280]">
              {t('charts.noTimelinePeriod')}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export interface TopExpensesPanelProps {
  topExpenses: TopExpenseItem[];
  currency?: string;
  onOpenLedger: () => void;
}

export const TopExpensesPanel: React.FC<TopExpensesPanelProps> = ({
  topExpenses,
  currency = 'IDR',
  onOpenLedger,
}) => {
  const { t, lang } = useTranslation();

  return (
    <div className="bg-white border border-[#DFE3E8] rounded-[4px] overflow-hidden flex flex-col">
      <div className="px-4 py-2.5 border-b border-[#DFE3E8] flex items-center justify-between bg-white">
        <h3 className="text-xs font-semibold uppercase tracking-[0.04em] text-[#374151]">
          {t('charts.topExpensesTitle')}
        </h3>
        <button
          type="button"
          onClick={onOpenLedger}
          className="text-[11px] font-medium text-[#1F2937] hover:underline"
        >
          {t('charts.viewAll')}
        </button>
      </div>

      <div className="divide-y divide-[#ECEFF2] flex-1">
        {topExpenses.map((tx, idx) => (
          <div
            key={tx.id}
            className="px-4 py-2 flex items-center justify-between gap-3 hover:bg-[#F7F8FA] transition-colors"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="tabular-data text-[11px] text-[#6B7280] w-4 text-center shrink-0">
                {idx + 1}
              </span>
              <div className="min-w-0">
                <div className="text-xs font-medium text-[#111827] truncate" title={tx.description}>
                  {tx.description}
                </div>
                <div className="text-[11px] text-[#6B7280] tabular-data truncate">
                  {formatDateIndo(tx.txDate, lang)} &bull; {tx.categoryName}
                  {tx.conversionNote ? ` • ${tx.conversionNote}` : ''}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-3 shrink-0">
              <span className="tabular-data text-xs font-semibold text-[#111827]">
                {formatCurrency(tx.totalPrice, currency, lang)}
              </span>
              <Badge status={tx.dataStatus} />
            </div>
          </div>
        ))}

        {topExpenses.length === 0 && (
          <div className="py-10 text-center text-xs text-[#6B7280]">
            {t('charts.noExpensesRecorded')}
          </div>
        )}
      </div>
    </div>
  );
};
