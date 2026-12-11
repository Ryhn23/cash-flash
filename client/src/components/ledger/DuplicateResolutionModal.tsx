import React, { useState } from 'react';
import { Modal } from '../ui/Modal.js';
import { Button } from '../ui/Button.js';
import type { Transaction } from '../../types/index.js';
import { formatCurrency } from '../../utils/format.js';
import { useTranslation } from '../../i18n/index.js';

export interface DuplicateResolutionModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: (note: string) => Promise<void>;
  transaction: Transaction | null;
  currency?: string;
  matchingDuplicates?: Transaction[];
}

export const DuplicateResolutionModal: React.FC<DuplicateResolutionModalProps> = ({
  isOpen,
  onClose,
  onConfirm,
  transaction,
  currency = 'IDR',
}) => {
  const [note, setNote] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { t, lang } = useTranslation();

  if (!transaction) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!note.trim() || note.trim().length < 3) {
      setError(t('modal.dupErrMin'));
      return;
    }

    setIsSubmitting(true);
    setError(null);
    try {
      await onConfirm(note.trim());
      setNote('');
      onClose();
    } catch (err: any) {
      setError(err.message || 'Gagal memverifikasi transaksi');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={t('modal.dupTitle')}
      maxWidth="md"
    >
      <form onSubmit={handleSubmit} className="space-y-3">
        {error && (
          <div className="p-2.5 bg-[#F7F8FA] border border-[#DFE3E8] text-[#111827] rounded-[3px] text-xs flex items-center gap-2">
            <i className="fa-solid fa-triangle-exclamation text-[#B91C1C]" />
            <span>{error}</span>
          </div>
        )}

        <div className="p-3 bg-[#F7F8FA] border border-[#DFE3E8] rounded-[3px] text-xs space-y-2">
          <div className="font-semibold flex items-center gap-1.5 text-[#111827]">
            <i className="fa-solid fa-triangle-exclamation text-[#B45309]" />
            <span>{t('modal.dupWarning')}</span>
          </div>
          <div className="grid grid-cols-2 gap-2 text-xs text-[#111827] pt-1.5 border-t border-[#DFE3E8]">
            <div>
              <span className="text-[#6B7280] block text-[10px] uppercase">{t('ledger.colDate')}</span>
              <span className="font-semibold tabular-data">{transaction.txDate}</span>
            </div>
            <div>
              <span className="text-[#6B7280] block text-[10px] uppercase">{t('modal.totalPrice')}</span>
              <span className="font-semibold tabular-data">{formatCurrency(transaction.totalPrice, currency, lang)}</span>
            </div>
            <div className="col-span-2">
              <span className="text-[#6B7280] block text-[10px] uppercase">{t('ledger.colDesc')}</span>
              <span className="font-medium text-[#111827]">{transaction.description}</span>
              {transaction.conversionNote && (
                <span className="block text-[10px] text-[#6B7280] tabular-data mt-0.5">
                  {transaction.conversionNote}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Mandatory Verification Note */}
        <div>
          <label className="block text-[11px] font-semibold text-[#374151] uppercase tracking-[0.03em] mb-1">
            {t('modal.dupReason')} <span className="text-[#C92A2A]">*</span>
          </label>
          <div className="flex flex-wrap gap-1.5 mb-2">
            {['Transaksi terpisah & sah', 'Nota berbeda', 'Pembelian bertahap'].map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setNote(preset)}
                className="px-2 py-0.5 text-[11px] rounded-[3px] bg-[#F7F8FA] hover:bg-[#ECEEF2] border border-[#C4CBD4] text-[#374151] transition-colors"
              >
                + {preset}
              </button>
            ))}
          </div>
          <textarea
            rows={2}
            className="w-full p-2 text-xs rounded-[3px] border border-[#C4CBD4] bg-white text-[#111827] focus:outline-none focus:border-[#1F2937]"
            placeholder={t('modal.dupPlaceholder')}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            required
            autoFocus
          />
        </div>

        <div className="pt-2 border-t border-[#DFE3E8] flex items-center justify-end gap-2">
          <Button type="button" variant="secondary" size="sm" onClick={onClose} disabled={isSubmitting}>
            {t('common.cancel')}
          </Button>
          <Button
            type="submit"
            variant="primary"
            size="sm"
            isLoading={isSubmitting}
            icon="fa-solid fa-check"
            aria-label={t('ledger.notDuplicate')}
          >
            {t('ledger.notDuplicate')}
          </Button>
        </div>
      </form>
    </Modal>
  );
};
