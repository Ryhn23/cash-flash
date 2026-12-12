import React, { useState, useEffect } from 'react';
import { Modal } from '../ui/Modal.js';
import { Button } from '../ui/Button.js';
import { Input } from '../ui/Input.js';
import { Select } from '../ui/Select.js';
import type {
  Transaction,
  GroupCategory,
  GroupProgram,
  FundingSource,
  CashAccount,
  CurrencyCode,
} from '../../types/index.js';
import {
  SUPPORTED_CURRENCIES,
  formatCurrency,
  getCurrencyDecimals,
  getCurrencyPlaceholder,
  parseCurrencyInput,
  roundForCurrency,
} from '../../utils/format.js';
import { useTranslation } from '../../i18n/index.js';
import clsx from 'clsx';

export interface TransactionModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (data: any) => Promise<void>;
  transaction?: Transaction | null;
  categories: GroupCategory[];
  programs?: GroupProgram[];
  fundingSources?: FundingSource[];
  accounts?: CashAccount[];
  units: string[];
  currency?: CurrencyCode;
  onCreateCategory?: (name: string, type?: 'EXPENSE' | 'INCOME') => Promise<GroupCategory | null>;
  onCreateProgram?: (name: string) => Promise<GroupProgram | null>;
  onCreateFundingSource?: (name: string) => Promise<FundingSource | null>;
  groupType?: 'MAIN' | 'SUB';
  isSubGroup?: boolean;
  initialValues?: {
    type?: 'EXPENSE' | 'INCOME' | 'TRANSFER';
    accountId?: string;
    currency?: CurrencyCode;
    entryMode?: 'ITEMIZED' | 'LUMP_SUM';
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
  programs = [],
  fundingSources = [],
  accounts = [],
  units,
  currency: groupCurrency = 'IDR',
  onCreateCategory,
  onCreateProgram,
  onCreateFundingSource,
  groupType,
  isSubGroup = false,
  initialValues,
}) => {
  const isEditing = !!transaction;
  const { t, lang } = useTranslation();

  const [calcMode, setCalcMode] = useState<'FORWARD' | 'REVERSE'>('FORWARD');
  const [entryMode, setEntryMode] = useState<'ITEMIZED' | 'LUMP_SUM'>('ITEMIZED');

  const [txDate, setTxDate] = useState('');
  const [type, setType] = useState<'EXPENSE' | 'INCOME' | 'TRANSFER'>('EXPENSE');
  const [expenseScope, setExpenseScope] = useState<'PROGRAM' | 'GENERAL' | 'SETTLEMENT'>('PROGRAM');
  const [description, setDescription] = useState('');
  const [categoryId, setCategoryId] = useState<string>('');
  const [programId, setProgramId] = useState<string>('');
  const [fundingSourceId, setFundingSourceId] = useState<string>('');
  const [accountId, setAccountId] = useState<string>('');
  const [transferAccountId, setTransferAccountId] = useState<string>('');
  const [quantity, setQuantity] = useState<number>(1);
  const [unit, setUnit] = useState<string>('Unit');
  const [customUnit, setCustomUnit] = useState<string>('');
  const [isCustomUnit, setIsCustomUnit] = useState(false);
  const [isAddingCategory, setIsAddingCategory] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [isCreatingCategory, setIsCreatingCategory] = useState(false);
  const [isAddingProgram, setIsAddingProgram] = useState(false);
  const [newProgramName, setNewProgramName] = useState('');
  const [isCreatingProgram, setIsCreatingProgram] = useState(false);
  const [isAddingFunding, setIsAddingFunding] = useState(false);
  const [newFundingName, setNewFundingName] = useState('');
  const [isCreatingFunding, setIsCreatingFunding] = useState(false);
  const [unitPrice, setUnitPrice] = useState<number>(0);
  const [totalPrice, setTotalPrice] = useState<number>(0);
  const [unitPriceText, setUnitPriceText] = useState<string>('');
  const [totalPriceText, setTotalPriceText] = useState<string>('');
  const [txCurrency, setTxCurrency] = useState<CurrencyCode>(groupCurrency);
  const [rateInput, setRateInput] = useState<string>('');
  const [isRateInverted, setIsRateInverted] = useState<boolean>(false);
  const [verificationNote, setVerificationNote] = useState<string>('');

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const defaultAccObj = accounts.find((a) => a.isDefault === 1) || accounts[0];
    const defaultAcc = defaultAccObj?.id || '';
    const secondAcc = accounts.find((a) => a.id !== defaultAcc)?.id || '';
    if (transaction) {
      const existingCurrency = (transaction.currency as CurrencyCode) || groupCurrency;
      const isForeignExisting = existingCurrency !== groupCurrency;
      const displayUnit = isForeignExisting && transaction.originalUnitPrice != null
        ? transaction.originalUnitPrice
        : transaction.unitPrice;
      const displayTotal = isForeignExisting && transaction.originalTotalPrice != null
        ? transaction.originalTotalPrice
        : transaction.totalPrice;

      setTxDate(transaction.txDate);
      setType(transaction.type);
      setExpenseScope(
        transaction.expenseKind === 'DEBT_SETTLEMENT'
          ? 'SETTLEMENT'
          : transaction.programId
            ? 'PROGRAM'
            : 'GENERAL'
      );
      setDescription(transaction.description);
      setCategoryId(transaction.categoryId || '');
      setProgramId(transaction.programId || '');
      setFundingSourceId(transaction.fundingSourceId || '');
      setAccountId(transaction.accountId || defaultAcc);
      setTransferAccountId(transaction.transferAccountId || secondAcc);
      setQuantity(transaction.quantity);
      setEntryMode(transaction.unit === 'Nominal' ? 'LUMP_SUM' : 'ITEMIZED');
      setTxCurrency(existingCurrency);
      setIsRateInverted(false);
      setRateInput(
        isForeignExisting && transaction.exchangeRate && transaction.exchangeRate > 0
          ? String(transaction.exchangeRate)
          : ''
      );
      setUnitPrice(displayUnit);
      setTotalPrice(displayTotal);
      setUnitPriceText(displayUnit ? String(displayUnit) : '');
      setTotalPriceText(displayTotal ? String(displayTotal) : '');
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
      const initialType =
        groupType === 'MAIN'
          ? initialValues?.type === 'TRANSFER'
            ? 'TRANSFER'
            : 'INCOME'
          : isSubGroup
            ? 'EXPENSE'
            : initialValues?.type || 'EXPENSE';
      const preselectedAccId = initialValues?.accountId || defaultAcc;
      const preselectedAccObj = accounts.find((a) => a.id === preselectedAccId) || defaultAccObj;
      const initialCurr = initialValues?.currency || (preselectedAccObj?.currency as CurrencyCode) || groupCurrency;
      const initialEntryMode = initialValues?.entryMode || (initialType === 'INCOME' ? 'LUMP_SUM' : 'ITEMIZED');
      const preferredCat =
        initialType === 'INCOME'
          ? categories.find((c) => c.type === 'INCOME')?.id || ''
          : categories.find((c) => c.type !== 'INCOME')?.id || categories[0]?.id || '';
      const activeProgs = programs.filter((p) => p.isActive !== 0);
      const preferredProg = initialType === 'EXPENSE' ? activeProgs[0]?.id || '' : '';

      setTxDate(new Date().toISOString().split('T')[0]);
      setType(initialType);
      setExpenseScope(activeProgs.length > 0 ? 'PROGRAM' : 'GENERAL');
      setDescription(initialValues?.description || '');
      setCategoryId(preferredCat);
      setProgramId(preferredProg);
      setFundingSourceId(fundingSources[0]?.id || '');
      setAccountId(preselectedAccId);
      setTransferAccountId(accounts.find((a) => a.id !== preselectedAccId)?.id || secondAcc);
      setQuantity(1);
      setUnit(units[0] || 'Unit');
      setCustomUnit('');
      setIsCustomUnit(false);
      setEntryMode(initialEntryMode);
      setTxCurrency(initialCurr);
      setIsRateInverted(false);
      setRateInput('');
      setUnitPrice(0);
      setTotalPrice(0);
      setUnitPriceText('');
      setTotalPriceText('');
      setVerificationNote('');
      setCalcMode('FORWARD');
    }
    setError(null);
    setIsAddingCategory(false);
    setNewCategoryName('');
    setIsAddingProgram(false);
    setNewProgramName('');
    setIsAddingFunding(false);
    setNewFundingName('');
  }, [transaction, isOpen, categories, programs, fundingSources, accounts, units, initialValues, groupCurrency]);

  const handleQuickCreateCategory = async () => {
    const trimmed = newCategoryName.trim();
    if (!trimmed || !onCreateCategory) return;
    setIsCreatingCategory(true);
    setError(null);
    try {
      const created = await onCreateCategory(trimmed, type === 'INCOME' ? 'INCOME' : 'EXPENSE');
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

  const handleQuickCreateProgram = async () => {
    const trimmed = newProgramName.trim();
    if (!trimmed || !onCreateProgram) return;
    setIsCreatingProgram(true);
    setError(null);
    try {
      const created = await onCreateProgram(trimmed);
      if (created) {
        setProgramId(created.id);
        setIsAddingProgram(false);
        setNewProgramName('');
      }
    } catch (err: any) {
      setError(err.message || 'Gagal menambahkan program baru');
    } finally {
      setIsCreatingProgram(false);
    }
  };

  const handleQuickCreateFunding = async () => {
    const trimmed = newFundingName.trim();
    if (!trimmed || !onCreateFundingSource) return;
    setIsCreatingFunding(true);
    setError(null);
    try {
      const created = await onCreateFundingSource(trimmed);
      if (created) {
        setFundingSourceId(created.id);
        setIsAddingFunding(false);
        setNewFundingName('');
      }
    } catch (err: any) {
      setError(err.message || 'Gagal menambahkan sumber dana baru');
    } finally {
      setIsCreatingFunding(false);
    }
  };

  const isForeignCurrency = txCurrency !== groupCurrency;
  const parsedRate = parseFloat(rateInput);
  const canonicalExchangeRate = isForeignCurrency
    ? Number.isFinite(parsedRate) && parsedRate > 0
      ? isRateInverted
        ? 1 / parsedRate
        : parsedRate
      : 0
    : 1;
  const convertedBaseTotal = isForeignCurrency
    ? roundForCurrency(totalPrice * canonicalExchangeRate, groupCurrency)
    : roundForCurrency(totalPrice, groupCurrency);

  const handleAccountSelect = (nextAccountId: string) => {
    setAccountId(nextAccountId);
    if (!isEditing) {
      const acc = accounts.find((a) => a.id === nextAccountId);
      if (acc?.currency) {
        setTxCurrency(acc.currency);
        setIsRateInverted(false);
      }
    }
  };

  const handleCurrencyChange = (nextCurrency: CurrencyCode) => {
    setTxCurrency(nextCurrency);
    setIsRateInverted(false);
    if (nextCurrency === groupCurrency) {
      setRateInput('');
    }
    const roundedUnit = roundForCurrency(unitPrice, nextCurrency);
    const roundedTotal = calcMode === 'FORWARD'
      ? roundForCurrency(quantity * roundedUnit, nextCurrency)
      : roundForCurrency(totalPrice, nextCurrency);
    setUnitPrice(roundedUnit);
    setTotalPrice(roundedTotal);
    setUnitPriceText(roundedUnit ? String(roundedUnit) : '');
    setTotalPriceText(roundedTotal ? String(roundedTotal) : '');
  };

  const handleToggleRateDirection = () => {
    if (Number.isFinite(parsedRate) && parsedRate > 0) {
      const inverted = 1 / parsedRate;
      setRateInput(Number(inverted.toPrecision(8)).toString());
    }
    setIsRateInverted((v) => !v);
  };

  const handleQuantityChange = (val: number) => {
    const qty = Math.max(0.001, val);
    setQuantity(qty);
    if (calcMode === 'FORWARD') {
      const nextTotal = roundForCurrency(qty * unitPrice, txCurrency);
      setTotalPrice(nextTotal);
      setTotalPriceText(nextTotal ? String(nextTotal) : '');
    } else {
      if (totalPrice > 0) {
        const nextUnit = totalPrice / qty;
        setUnitPrice(nextUnit);
        setUnitPriceText(nextUnit ? nextUnit.toFixed(2) : '');
      }
    }
  };

  const handleUnitPriceChange = (val: number, rawText?: string) => {
    setUnitPrice(val);
    if (rawText !== undefined) setUnitPriceText(rawText);
    if (calcMode === 'FORWARD') {
      const nextTotal = roundForCurrency(quantity * val, txCurrency);
      setTotalPrice(nextTotal);
      setTotalPriceText(nextTotal ? String(nextTotal) : '');
    }
  };

  const handleTotalPriceChange = (val: number, rawText?: string) => {
    setTotalPrice(val);
    if (rawText !== undefined) setTotalPriceText(rawText);
    if (calcMode === 'REVERSE') {
      if (quantity > 0) {
        const nextUnit = val / quantity;
        setUnitPrice(nextUnit);
        setUnitPriceText(nextUnit ? nextUnit.toFixed(2) : '');
      }
    }
  };

  const handleModeSwitch = (mode: 'FORWARD' | 'REVERSE') => {
    setCalcMode(mode);
    if (mode === 'FORWARD') {
      const nextTotal = roundForCurrency(quantity * unitPrice, txCurrency);
      setTotalPrice(nextTotal);
      setTotalPriceText(nextTotal ? String(nextTotal) : '');
    } else {
      if (quantity > 0 && totalPrice > 0) {
        const nextUnit = totalPrice / quantity;
        setUnitPrice(nextUnit);
        setUnitPriceText(nextUnit ? nextUnit.toFixed(2) : '');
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

    if (isForeignCurrency && canonicalExchangeRate <= 0) {
      setError(t('currency.errRatePositive'));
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
      const baseTotal = isForeignCurrency ? convertedBaseTotal : roundForCurrency(totalPrice, groupCurrency);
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
          unitPrice: baseTotal,
          totalPrice: baseTotal,
          currency: txCurrency,
          exchangeRate: canonicalExchangeRate,
          originalUnitPrice: isForeignCurrency ? roundForCurrency(totalPrice, txCurrency) : null,
          originalTotalPrice: isForeignCurrency ? roundForCurrency(totalPrice, txCurrency) : null,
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

    if (entryMode === 'LUMP_SUM') {
      if (totalPrice <= 0) {
        setError(t('modal.errTotalPositive'));
        return;
      }
      const baseTotal = isForeignCurrency ? convertedBaseTotal : roundForCurrency(totalPrice, groupCurrency);
      const resolvedExpenseKind = type === 'EXPENSE' && expenseScope === 'SETTLEMENT' ? 'DEBT_SETTLEMENT' : 'REGULAR';
      const resolvedProgramId =
        type === 'EXPENSE' && expenseScope !== 'GENERAL' ? programId || null : null;
      if (resolvedExpenseKind === 'DEBT_SETTLEMENT' && !resolvedProgramId) {
        setError('Program wajib dipilih untuk pelunasan piutang pagu');
        return;
      }
      setIsSubmitting(true);
      try {
        await onSubmit({
          txDate,
          type,
          expenseKind: resolvedExpenseKind,
          description: description.trim(),
          categoryId: categoryId || null,
          programId: resolvedProgramId,
          fundingSourceId: fundingSourceId || null,
          accountId: accountId || null,
          quantity: 1,
          unit: 'Nominal',
          unitPrice: baseTotal,
          totalPrice: baseTotal,
          currency: txCurrency,
          exchangeRate: canonicalExchangeRate,
          originalUnitPrice: isForeignCurrency ? roundForCurrency(totalPrice, txCurrency) : null,
          originalTotalPrice: isForeignCurrency ? roundForCurrency(totalPrice, txCurrency) : null,
          calcMode: 'REVERSE',
          entryMode: 'LUMP_SUM',
          verificationNote: verificationNote.trim() || undefined,
          receiptPath: !isEditing ? initialValues?.receiptPath : undefined,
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
    const baseTotal = isForeignCurrency ? convertedBaseTotal : roundForCurrency(totalPrice, groupCurrency);
    const baseUnitPrice = quantity > 0 ? baseTotal / quantity : baseTotal;
    const resolvedExpenseKind = type === 'EXPENSE' && expenseScope === 'SETTLEMENT' ? 'DEBT_SETTLEMENT' : 'REGULAR';
    const resolvedProgramId =
      type === 'EXPENSE' && expenseScope !== 'GENERAL' ? programId || null : null;
    if (resolvedExpenseKind === 'DEBT_SETTLEMENT' && !resolvedProgramId) {
      setError('Program wajib dipilih untuk pelunasan piutang pagu');
      return;
    }

    setIsSubmitting(true);
    try {
      await onSubmit({
        txDate,
        type,
        expenseKind: resolvedExpenseKind,
        description: description.trim(),
        categoryId: categoryId || null,
        programId: resolvedProgramId,
        fundingSourceId: fundingSourceId || null,
        accountId: accountId || null,
        quantity,
        unit: finalUnit,
        unitPrice: baseUnitPrice,
        totalPrice: baseTotal,
        currency: txCurrency,
        exchangeRate: canonicalExchangeRate,
        originalUnitPrice: isForeignCurrency ? unitPrice : null,
        originalTotalPrice: isForeignCurrency ? roundForCurrency(totalPrice, txCurrency) : null,
        calcMode,
        entryMode: 'ITEMIZED',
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
            <div
              className={clsx(
                'grid gap-1.5',
                groupType === 'MAIN'
                  ? accounts.length >= 2
                    ? 'grid-cols-2'
                    : 'grid-cols-1'
                  : isSubGroup
                    ? 'grid-cols-1'
                    : accounts.length >= 2
                      ? 'grid-cols-3'
                      : 'grid-cols-2'
              )}
            >
              {groupType !== 'MAIN' && (
                <button
                  type="button"
                  onClick={() => {
                    setType('EXPENSE');
                    if (!isEditing) {
                      setEntryMode(expenseScope === 'SETTLEMENT' ? 'LUMP_SUM' : 'ITEMIZED');
                      if (expenseScope === 'PROGRAM' && !programId && programs.length > 0) {
                        setProgramId(programs.find((p) => p.isActive !== 0)?.id || programs[0].id);
                      }
                    }
                  }}
                  className={clsx(
                    'h-8 px-2 text-xs font-medium rounded-[3px] border flex items-center justify-center gap-1 transition-colors',
                    type === 'EXPENSE'
                      ? 'bg-[#1F2937] border-[#1F2937] text-white font-semibold'
                      : 'bg-white border-[#C4CBD4] text-[#4B5563] hover:bg-[#F7F8FA]'
                  )}
                >
                  <i className="fa-solid fa-arrow-up text-[10px]" />
                  <span>{t('ledger.typeExpense')}</span>
                </button>
              )}
              {!isSubGroup && (
                <button
                  type="button"
                  onClick={() => {
                    setType('INCOME');
                    if (!isEditing) {
                      setEntryMode('LUMP_SUM');
                      setCategoryId(categories.find((c) => c.type === 'INCOME')?.id || '');
                      setProgramId('');
                    }
                  }}
                  className={clsx(
                    'h-8 px-2 text-xs font-medium rounded-[3px] border flex items-center justify-center gap-1 transition-colors',
                    type === 'INCOME'
                      ? 'bg-[#1F2937] border-[#1F2937] text-white font-semibold'
                      : 'bg-white border-[#C4CBD4] text-[#4B5563] hover:bg-[#F7F8FA]'
                  )}
                >
                  <i className="fa-solid fa-arrow-down text-[10px]" />
                  <span>{t('ledger.typeIncome')}</span>
                </button>
              )}
              {!isSubGroup && accounts.length >= 2 && (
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
                onChange={(e) => handleAccountSelect(e.target.value)}
                required
              >
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}{a.bankName ? ` — ${a.bankName}` : ''}{a.currency && a.currency !== groupCurrency ? ` (${a.currency})` : ''}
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
                    {a.name}{a.bankName ? ` — ${a.bankName}` : ''}{a.currency && a.currency !== groupCurrency ? ` (${a.currency})` : ''}
                  </option>
                ))}
              </Select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-semibold text-[#374151] uppercase tracking-[0.03em] mb-1">
                  {t('accounts.transferAmount')} ({txCurrency}) <span className="text-[#C92A2A]">*</span>
                </label>
                <input
                  type="text"
                  className="w-full input-base tabular-data font-semibold text-[#111827]"
                  value={
                    getCurrencyDecimals(txCurrency) === 0
                      ? totalPrice
                        ? formatCurrency(totalPrice, txCurrency, lang)
                        : ''
                      : totalPriceText
                  }
                  onChange={(e) => {
                    const parsed = parseCurrencyInput(e.target.value, txCurrency);
                    setTotalPrice(parsed);
                    setTotalPriceText(e.target.value.replace(/[^0-9.,]/g, ''));
                  }}
                  placeholder={getCurrencyPlaceholder(txCurrency)}
                  required
                />
              </div>

              <Select
                label={t('currency.label')}
                value={txCurrency}
                onChange={(e) => handleCurrencyChange(e.target.value as CurrencyCode)}
              >
                {SUPPORTED_CURRENCIES.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.code} ({c.symbol})
                  </option>
                ))}
              </Select>
            </div>
          </div>
        ) : (
          <>
            {type === 'EXPENSE' ? (
              <>
                {/* Alokasi Pengeluaran: Pagu Program | Kas Umum | Pelunasan Piutang */}
                {programs.length > 0 && (
                  <div>
                    <label className="block text-[11px] font-semibold text-[#374151] uppercase tracking-[0.03em] mb-1">
                      {t('modal.expenseScopeLabel')}
                    </label>
                    <div className="grid grid-cols-3 gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setExpenseScope('PROGRAM');
                          if (!programId && programs.length > 0) {
                            setProgramId(programs.find((p) => p.isActive !== 0)?.id || programs[0].id);
                          }
                          if (!isEditing) setEntryMode('ITEMIZED');
                        }}
                        className={clsx(
                          'h-8 px-2 text-xs font-medium rounded-[3px] border transition-colors truncate',
                          expenseScope === 'PROGRAM'
                            ? 'bg-[#1F2937] border-[#1F2937] text-white font-semibold'
                            : 'bg-white border-[#C4CBD4] text-[#4B5563] hover:bg-[#F7F8FA]'
                        )}
                      >
                        {t('modal.expenseScopeProgram')}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setExpenseScope('GENERAL');
                          setProgramId('');
                        }}
                        className={clsx(
                          'h-8 px-2 text-xs font-medium rounded-[3px] border transition-colors truncate',
                          expenseScope === 'GENERAL'
                            ? 'bg-[#1F2937] border-[#1F2937] text-white font-semibold'
                            : 'bg-white border-[#C4CBD4] text-[#4B5563] hover:bg-[#F7F8FA]'
                        )}
                      >
                        {t('modal.expenseScopeGeneral')}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setExpenseScope('SETTLEMENT');
                          setEntryMode('LUMP_SUM');
                          const deficitProg = programs.find((p) => (p.remainingBudget ?? 0) < 0);
                          if (deficitProg) {
                            setProgramId(deficitProg.id);
                          } else if (!programId && programs.length > 0) {
                            setProgramId(programs[0].id);
                          }
                        }}
                        className={clsx(
                          'h-8 px-2 text-xs font-medium rounded-[3px] border transition-colors truncate',
                          expenseScope === 'SETTLEMENT'
                            ? 'bg-[#1F2937] border-[#1F2937] text-white font-semibold'
                            : 'bg-white border-[#C4CBD4] text-[#4B5563] hover:bg-[#F7F8FA]'
                        )}
                      >
                        {t('modal.expenseScopeSettlement')}
                      </button>
                    </div>
                  </div>
                )}

                {/* Row 3a: Program (if PROGRAM/SETTLEMENT) + Kategori Transaksi */}
                <div className={clsx('grid gap-3', expenseScope !== 'GENERAL' && programs.length > 0 ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1')}>
                  {expenseScope !== 'GENERAL' && programs.length > 0 && (
                    !isAddingProgram ? (
                      <div>
                        <Select
                          label={expenseScope === 'SETTLEMENT' ? t('modal.settlementProgramLabel') : t('programs.selectLabel')}
                          value={programId}
                          onChange={(e) => {
                            if (e.target.value === '__CREATE_NEW__') {
                              setIsAddingProgram(true);
                              setNewProgramName('');
                            } else {
                              setProgramId(e.target.value);
                            }
                          }}
                          required
                        >
                          <option value="">{t('programs.selectPlaceholder')}</option>
                          {programs.map((p) => {
                            const rem = p.remainingBudget ?? p.budgetAllocation;
                            const statusNote =
                              p.budgetAllocation > 0 || rem < 0
                                ? ` (${rem < 0 ? `${t('programs.piutangLabel')} ` : ''}${formatCurrency(rem, groupCurrency, lang)})`
                                : '';
                            return (
                              <option key={p.id} value={p.id}>
                                {p.name}{statusNote}
                              </option>
                            );
                          })}
                          {expenseScope === 'PROGRAM' && onCreateProgram && (
                            <option value="__CREATE_NEW__">{t('programs.customOption')}</option>
                          )}
                        </Select>
                        {expenseScope === 'SETTLEMENT' && (() => {
                          const selProg = programs.find((p) => p.id === programId);
                          const rem = selProg?.remainingBudget ?? 0;
                          if (selProg && rem < 0) {
                            const deficit = Math.abs(rem);
                            return (
                              <button
                                type="button"
                                onClick={() => {
                                  setEntryMode('LUMP_SUM');
                                  setTxCurrency(groupCurrency);
                                  setRateInput('');
                                  setTotalPrice(deficit);
                                  setTotalPriceText(String(deficit));
                                }}
                                className="mt-1 text-[11px] font-medium text-[#1F2937] hover:underline tabular-data"
                              >
                                {t('modal.settlementFillDeficit', {
                                  amount: formatCurrency(deficit, groupCurrency, lang),
                                })}
                              </button>
                            );
                          }
                          return null;
                        })()}
                      </div>
                    ) : (
                      <div>
                        <label className="block text-[11px] font-semibold text-[#374151] uppercase tracking-[0.03em] mb-1">
                          {t('programs.selectLabel')}
                        </label>
                        <div className="flex items-center gap-1">
                          <input
                            type="text"
                            placeholder={t('programs.customPlaceholder')}
                            className="w-full input-base"
                            value={newProgramName}
                            onChange={(e) => setNewProgramName(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                handleQuickCreateProgram();
                              }
                            }}
                            autoFocus
                          />
                          <button
                            type="button"
                            disabled={isCreatingProgram || !newProgramName.trim()}
                            onClick={handleQuickCreateProgram}
                            className="px-2.5 h-9 bg-[#1F2937] text-white hover:bg-[#111827] rounded-[3px] text-xs font-medium disabled:opacity-40"
                          >
                            <i className={clsx(isCreatingProgram ? 'fa-solid fa-circle-notch fa-spin' : 'fa-solid fa-check')} />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setIsAddingProgram(false);
                              setNewProgramName('');
                            }}
                            className="px-2.5 h-9 text-[#4B5563] hover:text-[#111827] border border-[#C4CBD4] rounded-[3px] text-xs font-medium"
                          >
                            <i className="fa-solid fa-xmark" />
                          </button>
                        </div>
                      </div>
                    )
                  )}

                  {/* Kategori Transaksi */}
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
                      required={expenseScope !== 'SETTLEMENT' && categories.length > 0}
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
                </div>

                {/* Row 3b: Sumber Dana + Rekening Kas */}
                <div className={clsx('grid gap-3', accounts.length > 0 ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1')}>
                  {!isAddingFunding ? (
                    <Select
                      label={t('funding.selectLabel')}
                      value={fundingSourceId}
                      onChange={(e) => {
                        if (e.target.value === '__CREATE_NEW__') {
                          setIsAddingFunding(true);
                          setNewFundingName('');
                        } else {
                          setFundingSourceId(e.target.value);
                        }
                      }}
                    >
                      <option value="">{t('funding.selectPlaceholder')}</option>
                      {fundingSources.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                      {onCreateFundingSource && (
                        <option value="__CREATE_NEW__">{t('funding.customOption')}</option>
                      )}
                    </Select>
                  ) : (
                    <div>
                      <label className="block text-[11px] font-semibold text-[#374151] uppercase tracking-[0.03em] mb-1">
                        {t('funding.selectLabel')}
                      </label>
                      <div className="flex items-center gap-1">
                        <input
                          type="text"
                          placeholder={t('funding.customPlaceholder')}
                          className="w-full input-base"
                          value={newFundingName}
                          onChange={(e) => setNewFundingName(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleQuickCreateFunding();
                            }
                          }}
                          autoFocus
                        />
                        <button
                          type="button"
                          disabled={isCreatingFunding || !newFundingName.trim()}
                          onClick={handleQuickCreateFunding}
                          className="px-2.5 h-9 bg-[#1F2937] text-white hover:bg-[#111827] rounded-[3px] text-xs font-medium disabled:opacity-40"
                        >
                          <i className={clsx(isCreatingFunding ? 'fa-solid fa-circle-notch fa-spin' : 'fa-solid fa-check')} />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setIsAddingFunding(false);
                            setNewFundingName('');
                          }}
                          className="px-2.5 h-9 text-[#4B5563] hover:text-[#111827] border border-[#C4CBD4] rounded-[3px] text-xs font-medium"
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
                      onChange={(e) => handleAccountSelect(e.target.value)}
                    >
                      {accounts.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.name}{a.bankName ? ` — ${a.bankName}` : ''}{a.currency && a.currency !== groupCurrency ? ` (${a.currency})` : ''}
                        </option>
                      ))}
                    </Select>
                  )}
                </div>
              </>
            ) : (
              <>
                {/* INCOME: Pure external inflow (Sumber Dana, Kategori Opsional, Rekening Kas) */}
                <p className="text-[11px] text-[#6B7280]">{t('modal.incomeExternalHint')}</p>

                <div className={clsx('grid gap-3', accounts.length > 0 ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1')}>
                  {!isAddingFunding ? (
                    <Select
                      label={t('funding.selectLabel')}
                      value={fundingSourceId}
                      onChange={(e) => {
                        if (e.target.value === '__CREATE_NEW__') {
                          setIsAddingFunding(true);
                          setNewFundingName('');
                        } else {
                          setFundingSourceId(e.target.value);
                        }
                      }}
                    >
                      <option value="">{t('funding.selectPlaceholder')}</option>
                      {fundingSources.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                      {onCreateFundingSource && (
                        <option value="__CREATE_NEW__">{t('funding.customOption')}</option>
                      )}
                    </Select>
                  ) : (
                    <div>
                      <label className="block text-[11px] font-semibold text-[#374151] uppercase tracking-[0.03em] mb-1">
                        {t('funding.selectLabel')}
                      </label>
                      <div className="flex items-center gap-1">
                        <input
                          type="text"
                          placeholder={t('funding.customPlaceholder')}
                          className="w-full input-base"
                          value={newFundingName}
                          onChange={(e) => setNewFundingName(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleQuickCreateFunding();
                            }
                          }}
                          autoFocus
                        />
                        <button
                          type="button"
                          disabled={isCreatingFunding || !newFundingName.trim()}
                          onClick={handleQuickCreateFunding}
                          className="px-2.5 h-9 bg-[#1F2937] text-white hover:bg-[#111827] rounded-[3px] text-xs font-medium disabled:opacity-40"
                        >
                          <i className={clsx(isCreatingFunding ? 'fa-solid fa-circle-notch fa-spin' : 'fa-solid fa-check')} />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setIsAddingFunding(false);
                            setNewFundingName('');
                          }}
                          className="px-2.5 h-9 text-[#4B5563] hover:text-[#111827] border border-[#C4CBD4] rounded-[3px] text-xs font-medium"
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
                      onChange={(e) => handleAccountSelect(e.target.value)}
                    >
                      {accounts.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.name}{a.bankName ? ` — ${a.bankName}` : ''}{a.currency && a.currency !== groupCurrency ? ` (${a.currency})` : ''}
                        </option>
                      ))}
                    </Select>
                  )}
                </div>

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
              </>
            )}

            {/* Entry Mode (Nominal Uang vs Rincian Item), Calc Mode & Currency Selector */}
            <div className="flex flex-wrap items-center justify-between gap-2 p-2 bg-[#F7F8FA] border border-[#DFE3E8] rounded-[3px]">
              <div className="flex items-center gap-1 bg-white p-0.5 border border-[#C4CBD4] rounded-[3px]">
                <button
                  type="button"
                  onClick={() => setEntryMode('LUMP_SUM')}
                  className={clsx(
                    'px-2 py-0.5 text-[11px] font-medium rounded-[2px] transition-colors',
                    entryMode === 'LUMP_SUM'
                      ? 'bg-[#1F2937] text-white'
                      : 'text-[#4B5563] hover:text-[#111827]'
                  )}
                >
                  {t('modal.entryModeLumpSum')}
                </button>
                <button
                  type="button"
                  onClick={() => setEntryMode('ITEMIZED')}
                  className={clsx(
                    'px-2 py-0.5 text-[11px] font-medium rounded-[2px] transition-colors',
                    entryMode === 'ITEMIZED'
                      ? 'bg-[#1F2937] text-white'
                      : 'text-[#4B5563] hover:text-[#111827]'
                  )}
                >
                  {t('modal.entryModeItemized')}
                </button>
              </div>

              <div className="flex items-center gap-2">
                <select
                  aria-label={t('currency.txCurrency')}
                  value={txCurrency}
                  onChange={(e) => handleCurrencyChange(e.target.value as CurrencyCode)}
                  className="h-7 px-2 text-[11px] font-semibold bg-white border border-[#C4CBD4] rounded-[3px] text-[#111827] focus:outline-none focus:border-[#1F2937]"
                >
                  {SUPPORTED_CURRENCIES.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.code} ({c.symbol})
                    </option>
                  ))}
                </select>
                {entryMode === 'ITEMIZED' && (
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
                )}
              </div>
            </div>

            {/* Row 4: Lump-Sum Nominal OR Itemized (Qty, Unit, UnitPrice, TotalPrice) */}
            {entryMode === 'LUMP_SUM' ? (
              <div>
                <label className="block text-[11px] font-semibold text-[#374151] uppercase tracking-[0.03em] mb-1">
                  {t('modal.amountLabel')} ({txCurrency}) <span className="text-[#C92A2A]">*</span>
                </label>
                <input
                  type="text"
                  className="w-full input-base tabular-data font-semibold text-[#111827]"
                  value={
                    getCurrencyDecimals(txCurrency) === 0
                      ? totalPrice
                        ? formatCurrency(totalPrice, txCurrency, lang)
                        : ''
                      : totalPriceText
                  }
                  onChange={(e) => {
                    const parsed = parseCurrencyInput(e.target.value, txCurrency);
                    setTotalPrice(parsed);
                    setTotalPriceText(e.target.value.replace(/[^0-9.,]/g, ''));
                  }}
                  placeholder={getCurrencyPlaceholder(txCurrency)}
                  required
                />
              </div>
            ) : (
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
                    value={
                      calcMode === 'REVERSE'
                        ? unitPrice.toFixed(2)
                        : getCurrencyDecimals(txCurrency) === 0
                          ? unitPrice
                            ? unitPrice.toString()
                            : ''
                          : unitPriceText
                    }
                    onChange={(e) => {
                      if (calcMode === 'FORWARD') {
                        handleUnitPriceChange(
                          parseCurrencyInput(e.target.value, txCurrency),
                          e.target.value.replace(/[^0-9.,]/g, '')
                        );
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
                    value={
                      getCurrencyDecimals(txCurrency) === 0 || calcMode === 'FORWARD'
                        ? totalPrice
                          ? formatCurrency(totalPrice, txCurrency, lang)
                          : ''
                        : totalPriceText
                    }
                    onChange={(e) => {
                      if (calcMode === 'REVERSE') {
                        handleTotalPriceChange(
                          parseCurrencyInput(e.target.value, txCurrency),
                          e.target.value.replace(/[^0-9.,]/g, '')
                        );
                      }
                    }}
                    readOnly={calcMode === 'FORWARD'}
                    placeholder={getCurrencyPlaceholder(txCurrency)}
                    required
                  />
                </div>
              </div>
            )}
          </>
        )}

        {/* Manual Exchange Rate & Live Conversion Preview (only when txCurrency !== groupCurrency) */}
        {isForeignCurrency && (
          <div className="p-2.5 bg-[#F7F8FA] border border-[#DFE3E8] rounded-[3px] grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center">
            <div className="sm:col-span-7">
              <label className="block text-[10px] font-semibold text-[#374151] uppercase tracking-[0.03em] mb-1">
                {t('currency.exchangeRate')} <span className="text-[#C92A2A]">*</span>
              </label>
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-medium text-[#4B5563] whitespace-nowrap tabular-data">
                  1 {isRateInverted ? groupCurrency : txCurrency} =
                </span>
                <input
                  type="number"
                  step="any"
                  min="0.000001"
                  className="flex-1 min-w-0 input-base tabular-data font-semibold text-[#111827]"
                  placeholder="0"
                  value={rateInput}
                  onChange={(e) => setRateInput(e.target.value)}
                  required
                />
                <span className="text-xs font-medium text-[#4B5563] whitespace-nowrap tabular-data">
                  {isRateInverted ? txCurrency : groupCurrency}
                </span>
                <button
                  type="button"
                  onClick={handleToggleRateDirection}
                  title={t('currency.rateDirectionInvert')}
                  className="w-7 h-8 rounded-[3px] border border-[#C4CBD4] bg-white hover:bg-[#ECEEF2] text-[#374151] flex items-center justify-center shrink-0 transition-colors"
                >
                  <i className="fa-solid fa-right-left text-[10px]" />
                </button>
              </div>
            </div>

            <div className="sm:col-span-5 sm:text-right">
              <span className="block text-[10px] font-semibold text-[#6B7280] uppercase tracking-[0.03em]">
                {t('currency.convertedPreview', { code: groupCurrency })}
              </span>
              <div className="text-sm font-semibold tabular-data text-[#111827] mt-0.5">
                {canonicalExchangeRate > 0
                  ? formatCurrency(convertedBaseTotal, groupCurrency, lang)
                  : '-'}
              </div>
            </div>
          </div>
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
