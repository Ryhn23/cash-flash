import React, { useState, useRef } from 'react';
import { Modal } from '../ui/Modal.js';
import { Button } from '../ui/Button.js';
import { api } from '../../api/client.js';
import { formatRupiah } from '../../utils/format.js';
import { useTranslation } from '../../i18n/index.js';
import type { Transaction } from '../../types/index.js';

export interface ReceiptModalProps {
  isOpen: boolean;
  onClose: () => void;
  groupId: string;
  transaction: Transaction | null;
  onUploadSuccess: () => void;
}

export const ReceiptModal: React.FC<ReceiptModalProps> = ({
  isOpen,
  onClose,
  groupId,
  transaction,
  onUploadSuccess,
}) => {
  const [file, setFile] = useState<File | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { t } = useTranslation();

  if (!transaction) return null;

  const hasExistingReceipt = !!transaction.receiptPath;
  const receiptUrl = hasExistingReceipt ? `/uploads/${transaction.receiptPath}` : null;
  const isPdf = transaction.receiptPath?.toLowerCase().endsWith('.pdf');

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file) return;

    setIsUploading(true);
    setError(null);

    const formData = new FormData();
    formData.append('file', file);

    try {
      await api.post(`/api/groups/${groupId}/transactions/${transaction.id}/receipt`, formData);
      onUploadSuccess();
      setFile(null);
    } catch (err: any) {
      setError(err.message || 'Gagal mengunggah nota/lampiran');
    } finally {
      setIsUploading(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={t('modal.receiptTitle')}
      maxWidth="xl"
    >
      <div className="space-y-3">
        {error && (
          <div className="p-2.5 bg-[#F7F8FA] border border-[#DFE3E8] text-[#111827] rounded-[3px] text-xs flex items-center gap-2">
            <i className="fa-solid fa-triangle-exclamation text-[#B91C1C]" />
            <span>{error}</span>
          </div>
        )}

        <div className="text-xs pb-2 border-b border-[#ECEFF2] flex items-center justify-between">
          <span className="truncate max-w-[300px] text-[#111827] font-medium">{transaction.description}</span>
          <span className="tabular-data font-semibold text-[#111827]">{formatRupiah(transaction.totalPrice)}</span>
        </div>

        {/* Existing Receipt Preview */}
        {hasExistingReceipt && receiptUrl ? (
          <div className="border border-[#DFE3E8] rounded-[3px] overflow-hidden bg-[#F7F8FA] p-2">
            <div className="flex items-center justify-between pb-1.5 px-1 text-xs text-[#6B7280]">
              <span className="font-medium text-[#374151]">{t('modal.receiptAttached')}</span>
              <a
                href={receiptUrl}
                target="_blank"
                rel="noreferrer"
                className="text-[#1F2937] hover:underline font-medium flex items-center gap-1 text-[11px]"
              >
                <i className="fa-solid fa-arrow-up-right-from-square text-[10px]" />
                <span>{t('modal.receiptOpenFull')}</span>
              </a>
            </div>

            <div className="max-h-72 overflow-auto flex items-center justify-center bg-white rounded-[3px] border border-[#DFE3E8]">
              {isPdf ? (
                <iframe src={receiptUrl} title="Nota PDF" className="w-full h-72 border-none" />
              ) : (
                <img
                  src={receiptUrl}
                  alt="Bukti Nota"
                  className="max-h-72 object-contain"
                />
              )}
            </div>
          </div>
        ) : (
          <div className="p-4 border border-dashed border-[#C4CBD4] rounded-[3px] text-center text-xs text-[#6B7280] bg-[#F7F8FA]">
            <i className="fa-solid fa-receipt text-lg text-[#9CA3AF] mb-1" />
            <p>{t('modal.receiptEmpty')}</p>
          </div>
        )}

        {/* Upload Form */}
        <form onSubmit={handleUpload} className="pt-2 border-t border-[#DFE3E8] space-y-2.5">
          <label className="block text-[11px] font-semibold text-[#374151] uppercase tracking-[0.03em]">
            {hasExistingReceipt ? t('modal.receiptReplace') : t('modal.receiptUpload')}
          </label>

          <input
            type="file"
            ref={fileInputRef}
            onChange={(e) => setFile(e.target.files?.[0] || null)}
            accept="image/jpeg,image/png,image/webp,application/pdf"
            className="hidden"
          />

          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => fileInputRef.current?.click()}
              icon="fa-solid fa-paperclip"
            >
              {file ? file.name : t('modal.receiptChoose')}
            </Button>

            {file && (
              <Button type="submit" variant="primary" size="sm" isLoading={isUploading}>
                {t('modal.receiptUploadNow')}
              </Button>
            )}
          </div>
        </form>

        <div className="pt-2.5 border-t border-[#DFE3E8] flex justify-end">
          <Button variant="secondary" size="sm" onClick={onClose}>
            {t('common.close')}
          </Button>
        </div>
      </div>
    </Modal>
  );
};
