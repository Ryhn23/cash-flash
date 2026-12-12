import React, { useState, useRef } from 'react';
import { Modal } from '../ui/Modal.js';
import { Button } from '../ui/Button.js';
import { Badge } from '../ui/Badge.js';
import { api } from '../../api/client.js';
import { formatCurrency, formatExchangeRate } from '../../utils/format.js';
import { useTranslation } from '../../i18n/index.js';
import clsx from 'clsx';

export interface ExcelImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  groupId: string;
  currency?: string;
  canManage?: boolean;
  onImportSuccess: () => void;
}

export const ExcelImportModal: React.FC<ExcelImportModalProps> = ({
  isOpen,
  onClose,
  groupId,
  currency = 'IDR',
  canManage = false,
  onImportSuccess,
}) => {
  const [file, setFile] = useState<File | null>(null);
  const [isPreviewing, setIsPreviewing] = useState(false);
  const [isCommitting, setIsCommitting] = useState(false);
  const [isDownloadingTemplate, setIsDownloadingTemplate] = useState(false);
  const [autoCreateCategories, setAutoCreateCategories] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [report, setReport] = useState<any | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { t, lang } = useTranslation();

  const handleDownloadTemplate = async () => {
    setIsDownloadingTemplate(true);
    setError(null);
    try {
      const blob = await api.get<Blob>(`/api/groups/${groupId}/import/template`);
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'TEMPLATE_IMPOR_TRANSAKSI.xlsx';
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
    } catch (err: any) {
      setError(err.message || 'Gagal mengunduh template Excel');
    } finally {
      setIsDownloadingTemplate(false);
    }
  };

  const handleFileDrop = (e: React.DragEvent) => {
    e.preventDefault();
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      selectFile(e.dataTransfer.files[0]);
    }
  };

  const selectFile = (selected: File) => {
    setError(null);
    setReport(null);
    const ext = selected.name.toLowerCase();
    if (!ext.endsWith('.xlsx')) {
      setError('Hanya mendukung format file Excel (.xlsx)');
      return;
    }
    setFile(selected);
  };

  const handlePreview = async () => {
    if (!file) return;
    setIsPreviewing(true);
    setError(null);

    const formData = new FormData();
    formData.append('file', file);

    try {
      const res = await api.post<{ success: boolean; report: any }>(
        `/api/groups/${groupId}/import/preview`,
        formData
      );
      setReport(res.report);
    } catch (err: any) {
      setError(err.message || 'Gagal memproses berkas Excel');
    } finally {
      setIsPreviewing(false);
    }
  };

  const handleCommit = async () => {
    if (!report || report.validCount + report.duplicateCount === 0) return;
    setIsCommitting(true);
    setError(null);

    const validRows = report.rows
      .filter((r: any) => r.status === 'OK' || r.status === 'POTENTIAL_DUPLICATE')
      .map((r: any) => ({
        txDate: r.txDate,
        description: r.description,
        categoryId: r.categoryId,
        categoryName: r.categoryName || null,
        programId: r.type === 'EXPENSE' ? r.programId || null : null,
        fundingSourceId: r.fundingSourceId || null,
        accountId: r.accountId || null,
        quantity: r.quantity,
        unit: r.unit,
        unitPrice: r.unitPrice,
        totalPrice: r.totalPrice,
        currency: r.currency,
        exchangeRate: r.exchangeRate,
        originalUnitPrice: r.originalUnitPrice,
        originalTotalPrice: r.originalTotalPrice,
        type: r.type,
        expenseKind: r.type === 'EXPENSE' && r.expenseKind === 'DEBT_SETTLEMENT' ? 'DEBT_SETTLEMENT' : 'REGULAR',
        note: r.note,
      }));

    try {
      await api.post(`/api/groups/${groupId}/import/commit`, {
        rows: validRows,
        autoCreateCategories: canManage && autoCreateCategories,
      });
      onImportSuccess();
      onClose();
    } catch (err: any) {
      setError(err.message || 'Gagal menyimpan data impor');
    } finally {
      setIsCommitting(false);
    }
  };

  const reset = () => {
    setFile(null);
    setReport(null);
    setError(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={t('modal.excelTitle')}
      maxWidth="2xl"
    >
      <div className="space-y-3">
        {error && (
          <div className="p-2.5 bg-[#F7F8FA] border border-[#DFE3E8] text-[#111827] rounded-[3px] text-xs flex items-center gap-2">
            <i className="fa-solid fa-triangle-exclamation text-[#B91C1C]" />
            <span>{error}</span>
          </div>
        )}

        {/* Step 1: Upload or Drop Zone */}
        {!report ? (
          <div className="space-y-2.5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-2.5 bg-[#F7F8FA] border border-[#DFE3E8] rounded-[3px]">
              <p className="text-[11px] text-[#4B5563]">
                {t('modal.excelTemplateHint')}
              </p>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={handleDownloadTemplate}
                isLoading={isDownloadingTemplate}
                icon="fa-solid fa-download"
              >
                {t('modal.excelDownloadTemplate')}
              </Button>
            </div>

            <div
              onDragOver={(e) => e.preventDefault()}
              onDrop={handleFileDrop}
              className={clsx(
                'border border-dashed rounded-[3px] p-5 text-center transition-colors',
                file ? 'border-[#1F2937] bg-[#ECEEF2]/40' : 'border-[#C4CBD4] hover:border-[#1F2937] bg-[#F7F8FA]'
              )}
            >
              <input
                type="file"
                ref={fileInputRef}
                onChange={(e) => e.target.files?.[0] && selectFile(e.target.files[0])}
                accept=".xlsx"
                className="hidden"
              />

            <div className="w-8 h-8 rounded-[3px] bg-[#1F2937] text-white flex items-center justify-center mx-auto mb-2">
              <i className="fa-solid fa-file-excel text-sm" />
            </div>

            {file ? (
              <div className="space-y-1.5">
                <div className="text-xs font-semibold text-[#111827]">{file.name}</div>
                <div className="text-[11px] text-[#6B7280] tabular-data">
                  {(file.size / 1024).toFixed(1)} KB &bull; Siap divalidasi
                </div>
                <div className="flex items-center justify-center gap-2 pt-1.5">
                  <Button variant="secondary" size="sm" onClick={reset}>
                    {t('modal.excelOtherFile')}
                  </Button>
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={handlePreview}
                    isLoading={isPreviewing}
                    icon="fa-solid fa-magnifying-glass"
                  >
                    {t('modal.excelValidate')}
                  </Button>
                </div>
              </div>
            ) : (
              <div className="space-y-1.5">
                <div className="text-xs font-semibold text-[#111827]">
                  {t('modal.excelDrop')}
                </div>
                <p className="text-[11px] text-[#6B7280]">
                  {t('modal.excelFormats')}
                </p>
                <div className="pt-1.5">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => fileInputRef.current?.click()}
                  >
                    {t('modal.excelBrowse')}
                  </Button>
                </div>
              </div>
            )}
            </div>
          </div>
        ) : (
          /* Step 2: Dry-run Validation Report */
          <div className="space-y-3">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <div className="p-2 bg-white border border-[#DFE3E8] rounded-[3px] text-center">
                <div className="text-[10px] text-[#6B7280] font-semibold uppercase">{t('modal.excelTotalRows')}</div>
                <div className="text-base font-semibold tabular-data text-[#111827]">
                  {report.totalRows}
                </div>
              </div>
              <div className="p-2 bg-[#F7F8FA] border border-[#DFE3E8] rounded-[3px] text-center">
                <div className="text-[10px] text-[#6B7280] font-semibold uppercase">{t('modal.excelValid')}</div>
                <div className="text-base font-semibold tabular-data text-[#111827]">
                  {report.validCount}
                </div>
              </div>
              <div className="p-2 bg-[#F7F8FA] border border-[#DFE3E8] rounded-[3px] text-center">
                <div className="text-[10px] text-[#6B7280] font-semibold uppercase">{t('status.POTENTIAL_DUPLICATE')}</div>
                <div className="text-base font-semibold tabular-data text-[#111827]">
                  {report.duplicateCount}
                </div>
              </div>
              <div className="p-2 bg-[#F7F8FA] border border-[#DFE3E8] rounded-[3px] text-center">
                <div className="text-[10px] text-[#6B7280] font-semibold uppercase">{t('modal.excelIncomplete')}</div>
                <div className="text-base font-semibold tabular-data text-[#111827]">
                  {report.incompleteCount}
                </div>
              </div>
            </div>

            {/* Dry-Run Row Table Preview */}
            <div className="border border-[#DFE3E8] rounded-[4px] overflow-hidden max-h-60 overflow-y-auto bg-white">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="sticky top-0 bg-[#F7F8FA] border-b border-[#DFE3E8]">
                  <tr className="h-8">
                    <th className="px-3 w-10 text-center label-sm whitespace-nowrap">#</th>
                    <th className="px-3 label-sm whitespace-nowrap">{t('ledger.colDate')}</th>
                    <th className="px-3 label-sm whitespace-nowrap">{t('ledger.colType')}</th>
                    <th className="px-3 label-sm whitespace-nowrap">{t('ledger.colDesc')}</th>
                    <th className="px-3 label-sm whitespace-nowrap">{t('ledger.colCategory')}</th>
                    <th className="px-3 label-sm whitespace-nowrap">{t('programs.colProgram')} / {t('funding.title')}</th>
                    <th className="px-3 label-sm whitespace-nowrap">{t('accounts.colAccount')}</th>
                    <th className="px-3 text-right label-sm whitespace-nowrap">{t('ledger.colTotal')} ({currency})</th>
                    <th className="px-3 text-center label-sm whitespace-nowrap">{t('ledger.colStatus')}</th>
                  </tr>
                </thead>
                <tbody>
                  {report.rows.map((row: any) => (
                    <tr
                      key={row.rowNum}
                      className="h-9 border-b border-[#ECEFF2] last:border-b-0 hover:bg-[#F7F8FA] transition-colors"
                    >
                      <td className="px-3 text-center tabular-data text-[#6B7280]">
                        {row.rowNum}
                      </td>
                      <td className="px-3 tabular-data text-[#374151] whitespace-nowrap">{row.txDate || '-'}</td>
                      <td className="px-3 whitespace-nowrap text-[11px] font-medium text-[#111827]">
                        {row.type === 'INCOME'
                          ? t('ledger.typeIncome')
                          : row.expenseKind === 'DEBT_SETTLEMENT'
                            ? t('modal.expenseScopeSettlement')
                            : t('ledger.typeExpense')}
                      </td>
                      <td className="px-3 max-w-xs">
                        <div className="font-medium text-[#111827] truncate">{row.description}</div>
                        {row.errors?.length > 0 && (
                          <div className="text-[10px] text-[#B91C1C] truncate">{row.errors.join(', ')}</div>
                        )}
                      </td>
                      <td className="px-3 text-[#4B5563]">
                        {row.categoryName ? (
                          <span className="inline-flex items-center gap-1">
                            <span>{row.categoryName}</span>
                            {row.isNewCategory && (
                              <span className="px-1 py-0.5 text-[10px] font-semibold bg-[#ECEEF2] text-[#1F2937] rounded-[2px]">
                                {t('modal.excelNewCatBadge')}
                              </span>
                            )}
                          </span>
                        ) : (
                          <span className="italic text-[#9CA3AF]">-</span>
                        )}
                      </td>
                      <td className="px-3 text-[#4B5563] whitespace-nowrap">
                        <div className="truncate max-w-[140px]">{row.programName || '-'}</div>
                        {row.fundingSourceName && (
                          <div className="text-[10px] text-[#6B7280] truncate max-w-[140px]">
                            {row.fundingSourceName}
                          </div>
                        )}
                      </td>
                      <td className="px-3 text-[#4B5563] whitespace-nowrap">
                        {row.accountName || '-'}
                      </td>
                      <td className="px-3 text-right tabular-data font-semibold text-[#111827]">
                        <div>{formatCurrency(row.totalPrice, currency, lang)}</div>
                        {row.currency && row.currency !== currency && row.originalTotalPrice != null && (
                          <div className="text-[10px] font-normal text-[#6B7280]">
                            {formatCurrency(row.originalTotalPrice, row.currency, lang)} @ {formatExchangeRate(row.exchangeRate || 1, lang)}
                          </div>
                        )}
                      </td>
                      <td className="px-3 text-center">
                        <Badge status={row.status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {canManage && report.newCategoryNames?.length > 0 && (
              <label className="flex items-center gap-2 p-2 bg-[#F7F8FA] border border-[#DFE3E8] rounded-[3px] text-xs text-[#111827] cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoCreateCategories}
                  onChange={(e) => setAutoCreateCategories(e.target.checked)}
                  className="rounded border-[#C4CBD4]"
                />
                <span>{t('modal.excelAutoCreateCats', { count: report.newCategoryNames.length })}</span>
              </label>
            )}

            <div className="flex items-center justify-between pt-2.5 border-t border-[#DFE3E8]">
              <Button variant="secondary" size="sm" onClick={reset}>
                {t('modal.excelOtherFile')}
              </Button>
              <div className="flex items-center gap-2">
                <Button variant="secondary" size="sm" onClick={onClose}>
                  {t('common.close')}
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  onClick={handleCommit}
                  isLoading={isCommitting}
                  disabled={report.validCount + report.duplicateCount === 0}
                  icon="fa-solid fa-cloud-arrow-up"
                >
                  {t('modal.excelCommit', { count: report.validCount + report.duplicateCount })}
                </Button>
              </div>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
};
