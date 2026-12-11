import React from 'react';
import type { ProgramBreakdownItem } from '../../types/index.js';
import { formatCurrency } from '../../utils/format.js';
import { useTranslation } from '../../i18n/index.js';
import clsx from 'clsx';

export interface ProgramBudgetTableProps {
  programs: ProgramBreakdownItem[];
  currency?: string;
}

export const ProgramBudgetTable: React.FC<ProgramBudgetTableProps> = ({
  programs,
  currency = 'IDR',
}) => {
  const { t, lang } = useTranslation();

  if (programs.length === 0) return null;

  const totalBudget = programs.reduce((sum, p) => sum + p.budgetAllocation, 0);
  const totalExpense = programs.reduce((sum, p) => sum + p.expenseTotal, 0);
  const totalIncome = programs.reduce((sum, p) => sum + p.incomeTotal, 0);
  const totalRemaining = totalBudget + totalIncome - totalExpense;
  const totalUtil =
    totalBudget > 0 ? Number(((Math.max(0, totalExpense - totalIncome) / totalBudget) * 100).toFixed(1)) : 0;

  return (
    <div className="bg-white border border-[#DFE3E8] rounded-[4px] overflow-hidden">
      <div className="px-4 py-2.5 border-b border-[#DFE3E8] flex items-center justify-between bg-white">
        <h2 className="text-xs font-semibold uppercase tracking-[0.04em] text-[#374151]">
          {t('programs.title')}
        </h2>
        <span className="text-xs text-[#6B7280] tabular-data">{programs.length}</span>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs border-collapse">
          <thead>
            <tr className="h-8 bg-[#F7F8FA] border-b border-[#DFE3E8]">
              <th className="px-3 w-10 text-center label-sm whitespace-nowrap">#</th>
              <th className="px-3 label-sm whitespace-nowrap">{t('programs.colProgram')}</th>
              <th className="px-3 text-right label-sm whitespace-nowrap">{t('programs.colBudget')}</th>
              <th className="px-3 text-right label-sm whitespace-nowrap">{t('programs.colSpent')}</th>
              <th className="px-3 text-right label-sm whitespace-nowrap">{t('programs.colIncome')}</th>
              <th className="px-3 text-right label-sm whitespace-nowrap">{t('programs.colRemaining')}</th>
              <th className="px-3 text-right label-sm whitespace-nowrap">{t('programs.colUtil')}</th>
            </tr>
          </thead>
          <tbody>
            {programs.map((prog, idx) => {
              const isUnassigned = prog.id === null;
              const isNegative = prog.remainingBudget < 0;
              return (
                <tr
                  key={prog.id || 'unassigned'}
                  className="h-9 border-b border-[#ECEFF2] last:border-b-0 hover:bg-[#F7F8FA] transition-colors"
                >
                  <td className="px-3 text-center text-[#6B7280] tabular-data text-xs">{idx + 1}</td>
                  <td className="px-3 font-medium text-[#111827]">
                    <span className={clsx(isUnassigned && 'text-[#6B7280]')}>
                      {isUnassigned ? t('programs.unassigned') : prog.name}
                    </span>
                  </td>
                  <td className="px-3 text-right tabular-data text-[#4B5563]">
                    {prog.budgetAllocation > 0 ? formatCurrency(prog.budgetAllocation, currency, lang) : '-'}
                  </td>
                  <td className="px-3 text-right tabular-data text-[#111827]">
                    {formatCurrency(prog.expenseTotal, currency, lang)}
                  </td>
                  <td className="px-3 text-right tabular-data text-[#15803D]">
                    {prog.incomeTotal > 0 ? `+${formatCurrency(prog.incomeTotal, currency, lang)}` : '-'}
                  </td>
                  <td
                    className={clsx(
                      'px-3 text-right tabular-data font-semibold',
                      isNegative ? 'text-[#B91C1C]' : 'text-[#111827]'
                    )}
                  >
                    {formatCurrency(prog.remainingBudget, currency, lang)}
                  </td>
                  <td className="px-3 text-right tabular-data text-[#4B5563]">
                    {prog.budgetAllocation > 0 ? `${prog.utilizationPct}%` : '-'}
                  </td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr className="h-9 bg-[#F7F8FA] border-t border-[#DFE3E8] font-semibold text-[#111827]">
              <td colSpan={2} className="px-3 uppercase tracking-wider text-[11px]">
                {t('breakdown.total')}
              </td>
              <td className="px-3 text-right tabular-data text-xs text-[#4B5563]">
                {totalBudget > 0 ? formatCurrency(totalBudget, currency, lang) : '-'}
              </td>
              <td className="px-3 text-right tabular-data text-xs">
                {formatCurrency(totalExpense, currency, lang)}
              </td>
              <td className="px-3 text-right tabular-data text-xs text-[#15803D]">
                {totalIncome > 0 ? `+${formatCurrency(totalIncome, currency, lang)}` : '-'}
              </td>
              <td
                className={clsx(
                  'px-3 text-right tabular-data text-xs',
                  totalRemaining < 0 ? 'text-[#B91C1C]' : 'text-[#111827]'
                )}
              >
                {formatCurrency(totalRemaining, currency, lang)}
              </td>
              <td className="px-3 text-right tabular-data text-xs">
                {totalBudget > 0 ? `${totalUtil}%` : '-'}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
};
