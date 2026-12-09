import React, { useState, useRef } from 'react';
import { Modal } from '../ui/Modal.js';
import { Button } from '../ui/Button.js';
import { Badge } from '../ui/Badge.js';
import { api } from '../../api/client.js';
import { formatRupiah } from '../../utils/format.js';
import { useTranslation } from '../../i18n/index.js';
import clsx from 'clsx';

export interface ExcelImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  groupId: string;
  onImportSuccess: () => void;
}

export const ExcelImportModal: React.FC<ExcelImportModalProps> = ({
  isOpen,
  onClose,
  groupId,
  onImportSuccess,
}) => {
  const [file, setFile] = useState<File | null>(null);
  const [isPreviewing, setIsPreviewing] = useState(false);
  const [isCommitting, setIsCommitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [report, setReport] = useState<any | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { t } = useTranslation();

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
    if (!ext.endsWith('.xlsx') && !ext.endsWith('.xls') && !ext.endsWith('.csv')) {
      setError('Hanya mendukung format file spreadsheet (.xlsx, .xls, atau .csv)');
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
    if (!report || report.validCount === 0) return;
    setIsCommitting(true);
    setError(null);

    const validRows = report.rows
      .filter((r: any) => r.status === 'OK' || r.status === 'POTENTIAL_DUPLICATE')
      .map((r: any) => ({
        txDate: r.txDate,
        description: r.description,
        categoryId: r.categoryId,
        quantity: r.quantity,
        unit: r.unit,
        unitPrice: r.unitPrice,
        totalPrice: r.totalPrice,
        type: r.type,
        note: r.note,
      }));

    try {
      await api.post(`/api/groups/${groupId}/import/commit`, { rows: validRows });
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
          <div className="p-2.5 bg-rose-50 border border-rose-200 text-[#C92A2A] rounded-[3px] text-xs flex items-center gap-2">
            <i className="fa-solid fa-triangle-exclamation" />
            <span>{error}</span>
          </div>
        )}

        {/* Step 1: Upload or Drop Zone */}
        {!report ? (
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
              accept=".xlsx,.xls,.csv"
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
              <div className="p-2 bg-[#F0FDF4] border border-emerald-200 rounded-[3px] text-center">
                <div className="text-[10px] text-[#15803D] font-semibold uppercase">{t('modal.excelValid')}</div>
                <div className="text-base font-semibold tabular-data text-[#15803D]">
                  {report.validCount}
                </div>
              </div>
              <div className="p-2 bg-[#FFFBEB] border border-amber-200 rounded-[3px] text-center">
                <div className="text-[10px] text-[#B45309] font-semibold uppercase">{t('status.POTENTIAL_DUPLICATE')}</div>
                <div className="text-base font-semibold tabular-data text-[#B45309]">
                  {report.duplicateCount}
                </div>
              </div>
              <div className="p-2 bg-[#FEF2F2] border border-rose-200 rounded-[3px] text-center">
                <div className="text-[10px] text-[#C92A2A] font-semibold uppercase">{t('modal.excelIncomplete')}</div>
                <div className="text-base font-semibold tabular-data text-[#C92A2A]">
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
                    <th className="px-3 label-sm whitespace-nowrap">{t('ledger.colDesc')}</th>
                    <th className="px-3 label-sm whitespace-nowrap">{t('ledger.colCategory')}</th>
                    <th className="px-3 text-right label-sm whitespace-nowrap">{t('ledger.colTotal')} (Rp)</th>
                    <th className="px-3 text-center label-sm whitespace-nowrap">{t('ledger.colStatus')}</th>
                  </tr>
                </thead>
                <tbody>
                  {report.rows.map((row: any) => (
                    <tr
                      key={row.rowNum}
                      className={clsx(
                        'h-9 border-b border-[#ECEFF2] last:border-b-0 hover:bg-[#F7F8FA] transition-colors',
                        row.status === 'POTENTIAL_DUPLICATE' && 'bg-[#FFFBEB]/40',
                        row.status === 'INCOMPLETE' && 'bg-[#FEF2F2]/40'
                      )}
                    >
                      <td className="px-3 text-center tabular-data text-[#6B7280]">
                        {row.rowNum}
                      </td>
                      <td className="px-3 tabular-data text-[#374151]">{row.txDate || '-'}</td>
                      <td className="px-3 font-medium text-[#111827] truncate max-w-xs">{row.description}</td>
                      <td className="px-3 text-[#4B5563]">
                        {row.categoryName || <span className="italic text-[#9CA3AF]">Belum ada</span>}
                      </td>
                      <td className="px-3 text-right tabular-data font-semibold text-[#111827]">
                        {formatRupiah(row.totalPrice)}
                      </td>
                      <td className="px-3 text-center">
                        <Badge status={row.status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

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
