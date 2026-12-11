import React from 'react';
import type { CategoryBreakdownItem } from '../../types/index.js';
import { formatCurrency } from '../../utils/format.js';
import { useTranslation } from '../../i18n/index.js';
import clsx from 'clsx';

export interface CategoryBreakdownTableProps {
  categories: CategoryBreakdownItem[];
  totalExpense: number;
  currency?: string;
}

export const CategoryBreakdownTable: React.FC<CategoryBreakdownTableProps> = ({
  categories,
  totalExpense,
  currency = 'IDR',
}) => {
  const { t, lang } = useTranslation();
  const totalCount = categories.reduce((sum, c) => sum + c.count, 0);
  const totalAllocation = categories.reduce((sum, c) => sum + c.allocation, 0);

  return (
    <div className="bg-white border border-[#DFE3E8] rounded-[4px] overflow-hidden">
      <div className="px-4 py-2.5 border-b border-[#DFE3E8] flex items-center justify-between bg-white">
        <h2 className="text-xs font-semibold uppercase tracking-[0.04em] text-[#374151]">
          {t('breakdown.title')}
        </h2>
        <span className="text-xs text-[#6B7280] tabular-data">
          {t('breakdown.catCount', { count: categories.length })}
        </span>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs border-collapse">
          <thead>
            <tr className="h-8 bg-[#F7F8FA] border-b border-[#DFE3E8]">
              <th className="px-3 w-10 text-center label-sm whitespace-nowrap">#</th>
              <th className="px-3 label-sm whitespace-nowrap">{t('breakdown.colCategory')}</th>
              <th className="px-3 text-right label-sm whitespace-nowrap">{t('breakdown.colTx')}</th>
              <th className="px-3 text-right label-sm whitespace-nowrap">{t('breakdown.colBudget')}</th>
              <th className="px-3 text-right label-sm whitespace-nowrap">{t('breakdown.colExpense')}</th>
              <th className="px-3 text-right label-sm whitespace-nowrap">%</th>
            </tr>
          </thead>
          <tbody>
            {categories.map((cat, idx) => {
              const isUncategorized = cat.id === null;
              return (
                <tr
                  key={cat.id || 'uncategorized'}
                  className="h-9 border-b border-[#ECEFF2] last:border-b-0 hover:bg-[#F7F8FA] transition-colors"
                >
                  <td className="px-3 text-center text-[#6B7280] tabular-data text-xs">
                    {idx + 1}
                  </td>
                  <td className="px-3 font-medium text-[#111827]">
                    <span className={clsx(isUncategorized && (cat.count > 0 ? 'text-[#B45309]' : 'text-[#6B7280]'))}>
                      {isUncategorized ? t('ledger.uncategorizedLabel') : cat.name}
                    </span>
                  </td>
                  <td className="px-3 text-right tabular-data text-[#4B5563]">
                    {cat.count}
                  </td>
                  <td className="px-3 text-right tabular-data text-[#6B7280]">
                    {cat.allocation > 0 ? formatCurrency(cat.allocation, currency, lang) : '-'}
                  </td>
                  <td className="px-3 text-right tabular-data font-semibold text-[#111827]">
                    {formatCurrency(cat.total, currency, lang)}
                  </td>
                  <td className="px-3 text-right tabular-data text-[#4B5563]">
                    {cat.percentage}%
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
              <td className="px-3 text-right tabular-data text-xs">{totalCount}</td>
              <td className="px-3 text-right tabular-data text-xs text-[#6B7280]">
                {totalAllocation > 0 ? formatCurrency(totalAllocation, currency, lang) : '-'}
              </td>
              <td className="px-3 text-right tabular-data text-xs text-[#111827]">
                {formatCurrency(totalExpense, currency, lang)}
              </td>
              <td className="px-3 text-right tabular-data text-xs">
                {totalExpense > 0 ? '100%' : '0%'}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
};
