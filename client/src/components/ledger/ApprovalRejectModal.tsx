import React, { useState, useEffect } from 'react';
import { Modal } from '../ui/Modal.js';
import { Button } from '../ui/Button.js';
import type { Transaction } from '../../types/index.js';
import { formatCurrency } from '../../utils/format.js';
import { useTranslation } from '../../i18n/index.js';

export interface ApprovalRejectModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: (note: string) => Promise<void>;
  transaction: Transaction | null;
  currency?: string;
}

export const ApprovalRejectModal: React.FC<ApprovalRejectModalProps> = ({
  isOpen,
  onClose,
  onConfirm,
  transaction,
  currency = 'IDR',
}) => {
  const { t, lang } = useTranslation();
  const [note, setNote] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setNote('');
      setError(null);
    }
  }, [isOpen, transaction]);

  if (!transaction) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = note.trim();
    if (trimmed.length < 3) {
      setError(t('approval.rejectReasonPlaceholder'));
      return;
    }
    setIsSubmitting(true);
    setError(null);
    try {
      await onConfirm(trimmed);
      onClose();
    } catch (err: any) {
      setError(err.message || 'Gagal menolak transaksi');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={t('approval.rejectTitle')} maxWidth="md">
      <form onSubmit={handleSubmit} className="space-y-3">
        <div className="p-2.5 bg-[#F7F8FA] border border-[#DFE3E8] rounded-[3px] text-xs space-y-1">
          <div className="font-semibold text-[#111827] truncate">{transaction.description}</div>
          {transaction.conversionNote && (
            <div className="text-[10px] text-[#6B7280] tabular-data">{transaction.conversionNote}</div>
          )}
          <div className="text-[#6B7280] tabular-data flex items-center justify-between">
            <span>{transaction.txDate}</span>
            <span className="font-semibold text-[#111827]">{formatCurrency(transaction.totalPrice, currency, lang)}</span>
          </div>
        </div>

        {error && (
          <div className="p-2 bg-[#F7F8FA] border border-[#DFE3E8] text-[#111827] rounded-[3px] text-xs flex items-center gap-2">
            <i className="fa-solid fa-triangle-exclamation text-[#B91C1C]" />
            <span>{error}</span>
          </div>
        )}

        <div>
          <label className="block text-[11px] font-semibold text-[#374151] uppercase tracking-[0.03em] mb-1">
            {t('approval.rejectReasonLabel')} <span className="text-[#C92A2A]">*</span>
          </label>
          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={t('approval.rejectReasonPlaceholder')}
            rows={3}
            required
            className="w-full border border-[#C4CBD4] rounded-[3px] px-2.5 py-1.5 text-xs text-[#111827] focus:outline-none focus:border-[#1F2937]"
          />
        </div>

        <div className="flex items-center justify-end gap-2 pt-1">
          <Button type="button" variant="secondary" size="sm" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button type="submit" variant="danger" size="sm" isLoading={isSubmitting} icon="fa-solid fa-xmark">
            {t('approval.rejectConfirm')}
          </Button>
        </div>
      </form>
    </Modal>
  );
};
