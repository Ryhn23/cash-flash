import React from 'react';
import { useTranslation } from '../../i18n/index.js';
import clsx from 'clsx';

export interface TablePaginationProps {
  totalItems: number;
  pageIndex: number;
  pageSize: number;
  pageSizeOptions?: number[];
  onPageChange: (nextIndex: number) => void;
  onPageSizeChange: (nextSize: number) => void;
  className?: string;
}

export const TablePagination: React.FC<TablePaginationProps> = ({
  totalItems,
  pageIndex,
  pageSize,
  pageSizeOptions = [5, 10, 25],
  onPageChange,
  onPageSizeChange,
  className,
}) => {
  const { t, lang } = useTranslation();

  if (totalItems === 0) return null;

  const effectivePageSize = Math.max(1, pageSize);
  const pageCount = Math.max(1, Math.ceil(totalItems / effectivePageSize));
  const safePageIndex = Math.min(Math.max(0, pageIndex), pageCount - 1);
  const start = safePageIndex * effectivePageSize + 1;
  const end = Math.min((safePageIndex + 1) * effectivePageSize, totalItems);
  const canPrev = safePageIndex > 0;
  const canNext = safePageIndex < pageCount - 1;

  return (
    <div
      className={clsx(
        'no-print px-3 py-2 bg-[#F7F8FA] border-t border-[#DFE3E8] flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-[#6B7280]',
        className
      )}
    >
      <div className="flex items-center gap-2">
        <span>{t('ledger.showRows')}</span>
        <select
          value={pageSize}
          onChange={(e) => {
            onPageSizeChange(Number(e.target.value));
            onPageChange(0);
          }}
          className="h-7 px-2 rounded-[3px] border border-[#C4CBD4] bg-white text-[#111827] text-xs focus:outline-none focus:border-[#1F2937]"
        >
          {pageSizeOptions.map((size) => (
            <option key={size} value={size}>
              {size} {lang === 'en' ? 'rows' : 'baris'}
            </option>
          ))}
          <option value={Math.max(totalItems, 1000)}>{t('common.all')}</option>
        </select>
        <span className="text-[#DFE3E8]">|</span>
        <span className="tabular-data text-[#374151]">
          {start} &ndash; {end} / {totalItems}
        </span>
      </div>

      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={() => onPageChange(0)}
          disabled={!canPrev}
          className="h-8 w-8 sm:h-7 sm:w-7 rounded-[3px] bg-white border border-[#C4CBD4] flex items-center justify-center disabled:opacity-40 disabled:cursor-not-allowed hover:bg-[#ECEEF2] transition-colors"
          aria-label="First page"
        >
          <i className="fa-solid fa-angles-left text-[10px]" />
        </button>
        <button
          type="button"
          onClick={() => onPageChange(safePageIndex - 1)}
          disabled={!canPrev}
          className="h-8 w-8 sm:h-7 sm:w-7 rounded-[3px] bg-white border border-[#C4CBD4] flex items-center justify-center disabled:opacity-40 disabled:cursor-not-allowed hover:bg-[#ECEEF2] transition-colors"
          aria-label="Previous page"
        >
          <i className="fa-solid fa-angle-left text-[10px]" />
        </button>

        <span className="px-2 tabular-data text-[#374151]">
          {t('ledger.pageOf', {
            current: safePageIndex + 1,
            total: pageCount,
          })}
        </span>

        <button
          type="button"
          onClick={() => onPageChange(safePageIndex + 1)}
          disabled={!canNext}
          className="h-8 w-8 sm:h-7 sm:w-7 rounded-[3px] bg-white border border-[#C4CBD4] flex items-center justify-center disabled:opacity-40 disabled:cursor-not-allowed hover:bg-[#ECEEF2] transition-colors"
          aria-label="Next page"
        >
          <i className="fa-solid fa-angle-right text-[10px]" />
        </button>
        <button
          type="button"
          onClick={() => onPageChange(pageCount - 1)}
          disabled={!canNext}
          className="h-8 w-8 sm:h-7 sm:w-7 rounded-[3px] bg-white border border-[#C4CBD4] flex items-center justify-center disabled:opacity-40 disabled:cursor-not-allowed hover:bg-[#ECEEF2] transition-colors"
          aria-label="Last page"
        >
          <i className="fa-solid fa-angles-right text-[10px]" />
        </button>
      </div>
    </div>
  );
};
