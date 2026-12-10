import React, { useState, useEffect } from 'react';
import { Modal } from '../ui/Modal.js';
import { Button } from '../ui/Button.js';
import { Input } from '../ui/Input.js';
import { Select } from '../ui/Select.js';
import type { Transaction, GroupCategory, CashAccount } from '../../types/index.js';
import { formatRupiah, parseRupiahInput } from '../../utils/format.js';
import { useTranslation } from '../../i18n/index.js';
import clsx from 'clsx';

export interface TransactionModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (data: any) => Promise<void>;
  transaction?: Transaction | null;
  categories: GroupCategory[];
  accounts?: CashAccount[];
  units: string[];
  onCreateCategory?: (name: string) => Promise<GroupCategory | null>;
  initialValues?: {
    description?: string;
    receiptPath?: string;
  };
}

export const TransactionModal: React.FC<TransactionModalProps> = ({
  isOpen,
  onClose,
  onSubmit,
  transaction,
  categories,
  accounts = [],
  units,
  onCreateCategory,
  initialValues,
}) => {
  const isEditing = !!transaction;
  const { t } = useTranslation();

  const [calcMode, setCalcMode] = useState<'FORWARD' | 'REVERSE'>('FORWARD');

  const [txDate, setTxDate] = useState('');
  const [type, setType] = useState<'EXPENSE' | 'INCOME' | 'TRANSFER'>('EXPENSE');
  const [description, setDescription] = useState('');
  const [categoryId, setCategoryId] = useState<string>('');
  const [accountId, setAccountId] = useState<string>('');
  const [transferAccountId, setTransferAccountId] = useState<string>('');
  const [quantity, setQuantity] = useState<number>(1);
  const [unit, setUnit] = useState<string>('Unit');
  const [customUnit, setCustomUnit] = useState<string>('');
  const [isCustomUnit, setIsCustomUnit] = useState(false);
  const [isAddingCategory, setIsAddingCategory] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [isCreatingCategory, setIsCreatingCategory] = useState(false);
  const [unitPrice, setUnitPrice] = useState<number>(0);
  const [totalPrice, setTotalPrice] = useState<number>(0);
  const [verificationNote, setVerificationNote] = useState<string>('');

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const defaultAcc = accounts.find((a) => a.isDefault === 1)?.id || accounts[0]?.id || '';
    const secondAcc = accounts.find((a) => a.id !== defaultAcc)?.id || '';
    if (transaction) {
      setTxDate(transaction.txDate);
      setType(transaction.type);
      setDescription(transaction.description);
      setCategoryId(transaction.categoryId || '');
      setAccountId(transaction.accountId || defaultAcc);
      setTransferAccountId(transaction.transferAccountId || secondAcc);
      setQuantity(transaction.quantity);
      setUnitPrice(transaction.unitPrice);
      setTotalPrice(transaction.totalPrice);
      setVerificationNote(transaction.verificationNote || '');

      if (units.includes(transaction.unit)) {
        setUnit(transaction.unit);
        setIsCustomUnit(false);
      } else {
        setUnit('CUSTOM');
        setCustomUnit(transaction.unit);
        setIsCustomUnit(true);
      }
    } else {
      setTxDate(new Date().toISOString().split('T')[0]);
      setType('EXPENSE');
      setDescription(initialValues?.description || '');
      setCategoryId(categories[0]?.id || '');
      setAccountId(defaultAcc);
      setTransferAccountId(secondAcc);
      setQuantity(1);
      setUnit(units[0] || 'Unit');
      setCustomUnit('');
      setIsCustomUnit(false);
      setUnitPrice(0);
      setTotalPrice(0);
      setVerificationNote('');
      setCalcMode('FORWARD');
    }
      setError(null);
    setIsAddingCategory(false);
    setNewCategoryName('');
  }, [transaction, isOpen, categories, accounts, units, initialValues]);

  const handleQuickCreateCategory = async () => {
    const trimmed = newCategoryName.trim();
    if (!trimmed || !onCreateCategory) return;
    setIsCreatingCategory(true);
    setError(null);
    try {
      const created = await onCreateCategory(trimmed);
      if (created) {
        setCategoryId(created.id);
        setIsAddingCategory(false);
        setNewCategoryName('');
      }
    } catch (err: any) {
      setError(err.message || 'Gagal menambahkan kategori baru');
    } finally {
      setIsCreatingCategory(false);
    }
  };

  const handleQuantityChange = (val: number) => {
    const qty = Math.max(0.001, val);
    setQuantity(qty);
    if (calcMode === 'FORWARD') {
      setTotalPrice(Math.round(qty * unitPrice));
    } else {
      if (totalPrice > 0) {
        setUnitPrice(totalPrice / qty);
      }
    }
  };

  const handleUnitPriceChange = (val: number) => {
    setUnitPrice(val);
    if (calcMode === 'FORWARD') {
      setTotalPrice(Math.round(quantity * val));
    }
  };

  const handleTotalPriceChange = (val: number) => {
    setTotalPrice(val);
    if (calcMode === 'REVERSE') {
      if (quantity > 0) {
        setUnitPrice(val / quantity);
      }
    }
  };

  const handleModeSwitch = (mode: 'FORWARD' | 'REVERSE') => {
    setCalcMode(mode);
    if (mode === 'FORWARD') {
      setTotalPrice(Math.round(quantity * unitPrice));
    } else {
      if (quantity > 0 && totalPrice > 0) {
        setUnitPrice(totalPrice / quantity);
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!description.trim()) {
      setError(t('modal.errDescRequired'));
      return;
    }

    if (type === 'TRANSFER') {
      if (!accountId || !transferAccountId || accountId === transferAccountId) {
        setError(t('accounts.errSameAccount'));
        return;
      }
      if (totalPrice <= 0) {
        setError(t('modal.errTotalPositive'));
        return;
      }
      setIsSubmitting(true);
      try {
        await onSubmit({
          txDate,
          type: 'TRANSFER',
          description: description.trim(),
          accountId,
          transferAccountId,
          quantity: 1,
          unit: 'Transfer',
          unitPrice: totalPrice,
          totalPrice,
          calcMode: 'REVERSE',
          verificationNote: verificationNote.trim() || undefined,
        });
        onClose();
      } catch (err: any) {
        setError(err.message || 'Gagal menyimpan transaksi');
      } finally {
        setIsSubmitting(false);
      }
      return;
    }

    if (quantity <= 0) {
      setError(t('modal.errQtyPositive'));
      return;
    }

    if (totalPrice <= 0) {
      setError(t('modal.errTotalPositive'));
      return;
    }

    const finalUnit = isCustomUnit ? customUnit.trim() || 'Unit' : unit;

    setIsSubmitting(true);
    try {
      await onSubmit({
        txDate,
        type,
        description: description.trim(),
        categoryId: categoryId || null,
        accountId: accountId || null,
        quantity,
        unit: finalUnit,
        unitPrice,
        totalPrice,
        calcMode,
        verificationNote: verificationNote.trim() || undefined,
        receiptPath: !isEditing ? initialValues?.receiptPath : undefined,
      });
      onClose();
    } catch (err: any) {
      setError(err.message || 'Gagal menyimpan transaksi');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={isEditing ? t('modal.txEditTitle') : t('modal.txAddTitle')}
      maxWidth="xl"
    >
      <form onSubmit={handleSubmit} className="space-y-3">
        {error && (
          <div className="p-2.5 bg-[#F7F8FA] border border-[#DFE3E8] text-[#111827] rounded-[3px] text-xs flex items-center gap-2">
            <i className="fa-solid fa-triangle-exclamation text-[#B91C1C]" />
            <span>{error}</span>
          </div>
        )}

        {/* Row 1: Tanggal & Tipe Transaksi */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Input
            label={t('modal.txDate')}
            type="date"
            value={txDate}
            onChange={(e) => setTxDate(e.target.value)}
            required
          />

          <div>
            <label className="block text-[11px] font-semibold text-[#374151] uppercase tracking-[0.03em] mb-1">
              {t('modal.txType')} <span className="text-[#C92A2A]">*</span>
            </label>
            <div className={clsx('grid gap-1.5', accounts.length >= 2 ? 'grid-cols-3' : 'grid-cols-2')}>
              <button
                type="button"
                onClick={() => setType('EXPENSE')}
                className={clsx(
                  'h-8 px-2 text-xs font-medium rounded-[3px] border flex items-center justify-center gap-1 transition-colors',
                  type === 'EXPENSE'
                    ? 'bg-[#1F2937] border-[#1F2937] text-white font-semibold'
                    : 'bg-white border-[#C4CBD4] text-[#4B5563] hover:bg-[#F7F8FA]'
                )}
              >
                <i className="fa-solid fa-arrow-down text-[10px]" />
                <span>{t('ledger.typeExpense')}</span>
              </button>
              <button
                type="button"
                onClick={() => setType('INCOME')}
                className={clsx(
                  'h-8 px-2 text-xs font-medium rounded-[3px] border flex items-center justify-center gap-1 transition-colors',
                  type === 'INCOME'
                    ? 'bg-[#1F2937] border-[#1F2937] text-white font-semibold'
                    : 'bg-white border-[#C4CBD4] text-[#4B5563] hover:bg-[#F7F8FA]'
                )}
              >
                <i className="fa-solid fa-arrow-up text-[10px]" />
                <span>{t('ledger.typeIncome')}</span>
              </button>
              {accounts.length >= 2 && (
                <button
                  type="button"
                  onClick={() => setType('TRANSFER')}
                  className={clsx(
                    'h-8 px-2 text-xs font-medium rounded-[3px] border flex items-center justify-center gap-1 transition-colors',
                    type === 'TRANSFER'
                      ? 'bg-[#1F2937] border-[#1F2937] text-white font-semibold'
                      : 'bg-white border-[#C4CBD4] text-[#4B5563] hover:bg-[#F7F8FA]'
                  )}
                >
                  <i className="fa-solid fa-right-left text-[10px]" />
                  <span>{t('accounts.typeTransfer')}</span>
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Row 2: Deskripsi Transaksi */}
        <Input
          label={t('modal.txDesc')}
          placeholder={t('modal.txDescPlaceholder')}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          required
        />

        {/* Row 3: Transfer accounts OR Category + Account */}
        {type === 'TRANSFER' ? (
          <div className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Select
                label={t('accounts.fromAccount')}
                value={accountId}
                onChange={(e) => setAccountId(e.target.value)}
                required
              >
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </Select>

              <Select
                label={t('accounts.toAccount')}
                value={transferAccountId}
                onChange={(e) => setTransferAccountId(e.target.value)}
                required
              >
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </Select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-[#374151] uppercase tracking-[0.03em] mb-1">
                {t('accounts.transferAmount')} <span className="text-[#C92A2A]">*</span>
              </label>
              <input
                type="text"
                className="w-full input-base tabular-data font-semibold text-[#111827]"
                value={totalPrice ? formatRupiah(totalPrice) : ''}
                onChange={(e) => setTotalPrice(parseRupiahInput(e.target.value))}
                placeholder="Rp 0"
                required
              />
            </div>
          </div>
        ) : (
          <>
            <div className={clsx('grid gap-3', accounts.length > 0 ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1')}>
              {!isAddingCategory ? (
                <Select
                  label={t('modal.txCategory')}
                  value={categoryId}
                  onChange={(e) => {
                    if (e.target.value === '__CREATE_NEW__') {
                      setIsAddingCategory(true);
                      setNewCategoryName('');
                    } else {
                      setCategoryId(e.target.value);
                    }
                  }}
                  required={categories.length > 0}
                >
                  <option value="">{t('modal.txCategorySelect')}</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                  {onCreateCategory && (
                    <option value="__CREATE_NEW__">{t('modal.txCategoryCustomOption')}</option>
                  )}
                </Select>
              ) : (
                <div>
                  <label className="block text-[11px] font-semibold text-[#374151] uppercase tracking-[0.03em] mb-1">
                    {t('modal.txCategory')}
                  </label>
                  <div className="flex items-center gap-1">
                    <input
                      type="text"
                      placeholder={t('modal.txCategoryCustomPlaceholder')}
                      className="w-full input-base"
                      value={newCategoryName}
                      onChange={(e) => setNewCategoryName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleQuickCreateCategory();
                        }
                      }}
                      autoFocus
                    />
                    <button
                      type="button"
                      disabled={isCreatingCategory || !newCategoryName.trim()}
                      onClick={handleQuickCreateCategory}
                      className="px-2.5 h-9 bg-[#1F2937] text-white hover:bg-[#111827] rounded-[3px] text-xs font-medium disabled:opacity-40"
                      title={t('common.add')}
                    >
                      <i className={clsx(isCreatingCategory ? 'fa-solid fa-circle-notch fa-spin' : 'fa-solid fa-check')} />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setIsAddingCategory(false);
                        setNewCategoryName('');
                      }}
                      className="px-2.5 h-9 text-[#4B5563] hover:text-[#111827] border border-[#C4CBD4] rounded-[3px] text-xs font-medium"
                      title={t('common.cancel')}
                    >
                      <i className="fa-solid fa-xmark" />
                    </button>
                  </div>
                </div>
              )}

              {accounts.length > 0 && (
                <Select
                  label={t('accounts.selectAccount')}
                  value={accountId}
                  onChange={(e) => setAccountId(e.target.value)}
                >
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </Select>
              )}
            </div>

            {/* Dual-Direction Calculation Mode Selector */}
        <div className="flex items-center justify-between p-2 bg-[#F7F8FA] border border-[#DFE3E8] rounded-[3px]">
          <span className="text-xs font-semibold text-[#374151] flex items-center gap-1.5">
            <i className="fa-solid fa-calculator text-[#4B5563]" />
            <span>{t('modal.calcMethod')}</span>
          </span>
          <div className="flex items-center gap-1 bg-white p-0.5 border border-[#C4CBD4] rounded-[3px]">
            <button
              type="button"
              onClick={() => handleModeSwitch('FORWARD')}
              className={clsx(
                'px-2 py-0.5 text-[11px] font-medium rounded-[2px] transition-colors',
                calcMode === 'FORWARD'
                  ? 'bg-[#1F2937] text-white'
                  : 'text-[#4B5563] hover:text-[#111827]'
              )}
            >
              {t('modal.calcForward')}
            </button>
            <button
              type="button"
              onClick={() => handleModeSwitch('REVERSE')}
              className={clsx(
                'px-2 py-0.5 text-[11px] font-medium rounded-[2px] transition-colors',
                calcMode === 'REVERSE'
                  ? 'bg-[#1F2937] text-white'
                  : 'text-[#4B5563] hover:text-[#111827]'
              )}
            >
              {t('modal.calcReverse')}
            </button>
          </div>
        </div>

        {/* Row 4: Jumlah, Satuan, Harga Satuan, Total Harga */}
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
          <Input
            label={t('modal.qty')}
            type="number"
            step="any"
            min="0.001"
            value={quantity}
            onChange={(e) => handleQuantityChange(parseFloat(e.target.value) || 0)}
            required
          />

          <div>
            <label className="block text-[11px] font-semibold text-[#374151] uppercase tracking-[0.03em] mb-1">
              {t('modal.unit')} <span className="text-[#C92A2A]">*</span>
            </label>
            {!isCustomUnit ? (
              <select
                className="w-full input-base"
                value={unit}
                onChange={(e) => {
                  if (e.target.value === 'CUSTOM') {
                    setIsCustomUnit(true);
                  } else {
                    setUnit(e.target.value);
                  }
                }}
              >
                {units.map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
                <option value="CUSTOM">{t('modal.unitCustomOption')}</option>
              </select>
            ) : (
              <div className="flex items-center gap-1">
                <input
                  type="text"
                  placeholder={t('modal.unitCustomPlaceholder')}
                  className="w-full input-base"
                  value={customUnit}
                  onChange={(e) => setCustomUnit(e.target.value)}
                  autoFocus
                />
                <button
                  type="button"
                  onClick={() => setIsCustomUnit(false)}
                  className="px-2 py-1.5 text-xs text-[#6B7280] hover:text-[#111827]"
                >
                  <i className="fa-solid fa-rotate-left" />
                </button>
              </div>
            )}
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-[#374151] uppercase tracking-[0.03em] mb-1">
              {t('modal.unitPrice')}
              {calcMode === 'REVERSE' && <span className="text-[#6B7280] font-normal"> (Auto)</span>}
            </label>
            <input
              type="text"
              className={clsx(
                'w-full input-base tabular-data',
                calcMode === 'REVERSE' && 'bg-[#F7F8FA] text-[#4B5563]'
              )}
              value={calcMode === 'REVERSE' ? unitPrice.toFixed(2) : unitPrice ? unitPrice.toString() : ''}
              onChange={(e) => {
                if (calcMode === 'FORWARD') {
                  handleUnitPriceChange(parseRupiahInput(e.target.value));
                }
              }}
              readOnly={calcMode === 'REVERSE'}
              placeholder="0"
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-[#374151] uppercase tracking-[0.03em] mb-1">
              {t('modal.totalPrice')} <span className="text-[#C92A2A]">*</span>
              {calcMode === 'FORWARD' && <span className="text-[#6B7280] font-normal"> (Auto)</span>}
            </label>
            <input
              type="text"
              className={clsx(
                'w-full input-base tabular-data font-semibold',
                calcMode === 'FORWARD' ? 'bg-[#ECEEF2] text-[#111827]' : 'bg-white text-[#111827]'
              )}
              value={totalPrice ? formatRupiah(totalPrice) : ''}
              onChange={(e) => {
                if (calcMode === 'REVERSE') {
                  handleTotalPriceChange(parseRupiahInput(e.target.value));
                }
              }}
              readOnly={calcMode === 'FORWARD'}
              placeholder="Rp 0"
              required
            />
          </div>
        </div>
          </>
        )}

        {/* Row 5: Catatan / Keterangan */}
        <div>
          <label className="block text-[11px] font-semibold text-[#374151] uppercase tracking-[0.03em] mb-1">
            {t('modal.notes')}
          </label>
          <textarea
            rows={2}
            className="w-full p-2 text-xs rounded-[3px] border border-[#C4CBD4] bg-white text-[#111827] focus:outline-none focus:border-[#1F2937]"
            placeholder={t('modal.notesPlaceholder')}
            value={verificationNote}
            onChange={(e) => setVerificationNote(e.target.value)}
          />
        </div>

        {/* Actions Footer */}
        <div className="pt-2.5 border-t border-[#DFE3E8] flex items-center justify-end gap-2">
          <Button type="button" variant="secondary" size="sm" onClick={onClose} disabled={isSubmitting}>
            {t('common.cancel')}
          </Button>
          <Button type="submit" variant="primary" size="sm" isLoading={isSubmitting}>
            {isEditing ? t('modal.txSubmitEdit') : t('modal.txSubmitAdd')}
          </Button>
        </div>
      </form>
    </Modal>
  );
};
