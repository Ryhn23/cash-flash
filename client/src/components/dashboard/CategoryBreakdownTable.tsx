import React from 'react';
import type { CategoryBreakdownItem } from '../../types/index.js';
import { formatRupiah } from '../../utils/format.js';
import { useTranslation } from '../../i18n/index.js';
import clsx from 'clsx';

export interface CategoryBreakdownTableProps {
  categories: CategoryBreakdownItem[];
  totalExpense: number;
}

export const CategoryBreakdownTable: React.FC<CategoryBreakdownTableProps> = ({
  categories,
  totalExpense,
}) => {
  const { t } = useTranslation();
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
            <tr className="bg-[#F3F4F6] border-b border-[#DFE3E8] h-8">
              <th className="px-3 w-10 text-center label-sm border-r border-[#E5E7EB]/80">#</th>
              <th className="px-3 label-sm border-r border-[#E5E7EB]/80">{t('breakdown.colCategory')}</th>
              <th className="px-3 text-right label-sm border-r border-[#E5E7EB]/80">{t('breakdown.colTx')}</th>
              <th className="px-3 text-right label-sm border-r border-[#E5E7EB]/80">{t('breakdown.colBudget')}</th>
              <th className="px-3 text-right label-sm border-r border-[#E5E7EB]/80">{t('breakdown.colExpense')}</th>
              <th className="px-3 text-right label-sm border-r border-[#E5E7EB]/80">%</th>
              <th className="px-3 w-32 label-sm">{t('breakdown.colShare')}</th>
            </tr>
          </thead>
          <tbody>
            {categories.map((cat, idx) => {
              const isUncategorized = cat.id === null;
              return (
                <tr
                  key={cat.id || 'uncategorized'}
                  className={clsx(
                    'h-[34px] border-b border-[#ECEFF2] hover:bg-[#F7F8FA] transition-colors',
                    isUncategorized && cat.count > 0 && 'bg-[#FFFBEB]/40'
                  )}
                >
                  <td className="px-3 text-center text-[#6B7280] tabular-data text-xs">
                    {idx + 1}
                  </td>
                  <td className="px-3 font-medium text-[#111827]">
                    <div className="flex items-center gap-2">
                      <span
                        className={clsx(
                          'w-1.5 h-1.5 rounded-full shrink-0',
                          isUncategorized ? 'bg-[#D97706]' : 'bg-[#2C5282]'
                        )}
                      />
                      <span className={clsx(isUncategorized && 'italic text-[#B45309] font-semibold')}>
                        {isUncategorized ? t('ledger.uncategorizedLabel') : cat.name}
                      </span>
                    </div>
                  </td>
                  <td className="px-3 text-right tabular-data text-[#374151]">
                    {cat.count}
                  </td>
                  <td className="px-3 text-right tabular-data text-[#6B7280]">
                    {cat.allocation > 0 ? formatRupiah(cat.allocation) : '-'}
                  </td>
                  <td className="px-3 text-right tabular-data font-semibold text-[#111827]">
                    {formatRupiah(cat.total)}
                  </td>
                  <td className="px-3 text-right tabular-data font-medium text-[#374151]">
                    {cat.percentage}%
                  </td>
                  <td className="px-3">
                    <div className="w-full bg-[#ECEEF2] h-1 rounded-full overflow-hidden">
                      <div
                        className={clsx(
                          'h-full rounded-full transition-all duration-300',
                          isUncategorized ? 'bg-[#D97706]' : 'bg-[#2C5282]'
                        )}
                        style={{ width: `${Math.min(cat.percentage, 100)}%` }}
                      />
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr className="bg-[#F7F8FA] border-t-2 border-[#1F2937] font-semibold text-[#111827] h-9">
              <td colSpan={2} className="px-3 uppercase tracking-wider text-[11px]">
                {t('breakdown.total')}
              </td>
              <td className="px-3 text-right tabular-data text-xs">{totalCount}</td>
              <td className="px-3 text-right tabular-data text-xs text-[#6B7280]">
                {totalAllocation > 0 ? formatRupiah(totalAllocation) : '-'}
              </td>
              <td className="px-3 text-right tabular-data text-xs text-[#111827]">
                {formatRupiah(totalExpense)}
              </td>
              <td className="px-3 text-right tabular-data text-xs">100.0%</td>
              <td className="px-3">
                <div className="w-full bg-[#1F2937] h-1 rounded-full" />
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
};
