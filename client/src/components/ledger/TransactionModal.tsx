import React, { useState, useEffect } from 'react';
import { Modal } from '../ui/Modal.js';
import { Button } from '../ui/Button.js';
import { Input } from '../ui/Input.js';
import { Select } from '../ui/Select.js';
import type { Transaction, GroupCategory } from '../../types/index.js';
import { formatRupiah, parseRupiahInput } from '../../utils/format.js';
import clsx from 'clsx';

export interface TransactionModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (data: any) => Promise<void>;
  transaction?: Transaction | null;
  categories: GroupCategory[];
  units: string[];
}

export const TransactionModal: React.FC<TransactionModalProps> = ({
  isOpen,
  onClose,
  onSubmit,
  transaction,
  categories,
  units,
}) => {
  const isEditing = !!transaction;

  const [calcMode, setCalcMode] = useState<'FORWARD' | 'REVERSE'>('FORWARD');

  const [txDate, setTxDate] = useState('');
  const [type, setType] = useState<'EXPENSE' | 'INCOME'>('EXPENSE');
  const [description, setDescription] = useState('');
  const [categoryId, setCategoryId] = useState<string>('');
  const [quantity, setQuantity] = useState<number>(1);
  const [unit, setUnit] = useState<string>('Unit');
  const [customUnit, setCustomUnit] = useState<string>('');
  const [isCustomUnit, setIsCustomUnit] = useState(false);
  const [unitPrice, setUnitPrice] = useState<number>(0);
  const [totalPrice, setTotalPrice] = useState<number>(0);
  const [verificationNote, setVerificationNote] = useState<string>('');

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (transaction) {
      setTxDate(transaction.txDate);
      setType(transaction.type);
      setDescription(transaction.description);
      setCategoryId(transaction.categoryId || '');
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
      setDescription('');
      setCategoryId(categories[0]?.id || '');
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
  }, [transaction, isOpen, categories, units]);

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
      setError('Uraian belanja wajib diisi');
      return;
    }

    if (quantity <= 0) {
      setError('Jumlah (Qty) harus lebih dari 0');
      return;
    }

    if (totalPrice <= 0) {
      setError('Total harga harus lebih dari Rp 0');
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
        quantity,
        unit: finalUnit,
        unitPrice,
        totalPrice,
        calcMode,
        verificationNote: verificationNote.trim() || undefined,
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
      title={isEditing ? 'Ubah Transaksi' : 'Tambah Transaksi'}
      maxWidth="xl"
    >
      <form onSubmit={handleSubmit} className="space-y-3">
        {error && (
          <div className="p-2.5 bg-rose-50 border border-rose-200 text-[#C92A2A] rounded-[3px] text-xs flex items-center gap-2">
            <i className="fa-solid fa-triangle-exclamation" />
            <span>{error}</span>
          </div>
        )}

        {/* Row 1: Tanggal & Tipe Transaksi */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Input
            label="Tanggal Transaksi"
            type="date"
            value={txDate}
            onChange={(e) => setTxDate(e.target.value)}
            required
          />

          <div>
            <label className="block text-[11px] font-semibold text-[#374151] uppercase tracking-[0.03em] mb-1">
              Tipe Transaksi <span className="text-[#C92A2A]">*</span>
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setType('EXPENSE')}
                className={clsx(
                  'h-8 px-3 text-xs font-medium rounded-[3px] border flex items-center justify-center gap-1.5 transition-colors',
                  type === 'EXPENSE'
                    ? 'bg-[#FEF2F2] border-rose-300 text-[#C92A2A] font-semibold'
                    : 'bg-white border-[#C4CBD4] text-[#4B5563] hover:bg-[#F7F8FA]'
                )}
              >
                <i className="fa-solid fa-arrow-down text-[10px]" />
                <span>Pengeluaran</span>
              </button>
              <button
                type="button"
                onClick={() => setType('INCOME')}
                className={clsx(
                  'h-8 px-3 text-xs font-medium rounded-[3px] border flex items-center justify-center gap-1.5 transition-colors',
                  type === 'INCOME'
                    ? 'bg-[#F0FDF4] border-emerald-300 text-[#15803D] font-semibold'
                    : 'bg-white border-[#C4CBD4] text-[#4B5563] hover:bg-[#F7F8FA]'
                )}
              >
                <i className="fa-solid fa-arrow-up text-[10px]" />
                <span>Pemasukan</span>
              </button>
            </div>
          </div>
        </div>

        {/* Row 2: Uraian Deskripsi */}
        <Input
          label="Uraian / Deskripsi Belanja"
          placeholder="Contoh: Biaya Operasional Kantor, Kertas HVS A4..."
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          required
        />

        {/* Row 3: Kategori */}
        <Select
          label="Kategori Pengeluaran"
          value={categoryId}
          onChange={(e) => setCategoryId(e.target.value)}
          required
        >
          <option value="">-- Pilih Kategori --</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </Select>

        {/* Dual-Direction Calculation Mode Selector */}
        <div className="flex items-center justify-between p-2 bg-[#F7F8FA] border border-[#DFE3E8] rounded-[3px]">
          <span className="text-xs font-semibold text-[#374151] flex items-center gap-1.5">
            <i className="fa-solid fa-calculator text-[#4B5563]" />
            <span>Metode Perhitungan:</span>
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
              Mode A: Qty &times; Satuan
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
              Mode B: Split dari Total Nota
            </button>
          </div>
        </div>

        {/* Row 4: Jumlah, Satuan, Harga Satuan, Total Harga */}
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
          <Input
            label="Jumlah (Qty)"
            type="number"
            step="any"
            min="0.001"
            value={quantity}
            onChange={(e) => handleQuantityChange(parseFloat(e.target.value) || 0)}
            required
          />

          <div>
            <label className="block text-[11px] font-semibold text-[#374151] uppercase tracking-[0.03em] mb-1">
              Satuan <span className="text-[#C92A2A]">*</span>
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
                <option value="CUSTOM">+ Tulis Satuan Lain...</option>
              </select>
            ) : (
              <div className="flex items-center gap-1">
                <input
                  type="text"
                  placeholder="Ketik satuan..."
                  className="w-full input-base"
                  value={customUnit}
                  onChange={(e) => setCustomUnit(e.target.value)}
                  autoFocus
                />
                <button
                  type="button"
                  onClick={() => setIsCustomUnit(false)}
                  className="px-2 py-1.5 text-xs text-[#6B7280] hover:text-[#111827]"
                  title="Kembali ke daftar satuan"
                >
                  <i className="fa-solid fa-rotate-left" />
                </button>
              </div>
            )}
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-[#374151] uppercase tracking-[0.03em] mb-1">
              Harga Satuan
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
              Total Harga <span className="text-[#C92A2A]">*</span>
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

        {/* Row 5: Catatan / Keterangan */}
        <div>
          <label className="block text-[11px] font-semibold text-[#374151] uppercase tracking-[0.03em] mb-1">
            Catatan Tambahan
          </label>
          <textarea
            rows={2}
            className="w-full p-2 text-xs rounded-[3px] border border-[#C4CBD4] bg-white text-[#111827] focus:outline-none focus:border-[#1F2937]"
            placeholder="Nomor nota, spesifikasi item, atau catatan tambahan..."
            value={verificationNote}
            onChange={(e) => setVerificationNote(e.target.value)}
          />
        </div>

        {/* Actions Footer */}
        <div className="pt-2.5 border-t border-[#DFE3E8] flex items-center justify-end gap-2">
          <Button type="button" variant="secondary" size="sm" onClick={onClose} disabled={isSubmitting}>
            Batal
          </Button>
          <Button type="submit" variant="primary" size="sm" isLoading={isSubmitting}>
            {isEditing ? 'Perbarui Transaksi' : 'Simpan Transaksi'}
          </Button>
        </div>
      </form>
    </Modal>
  );
};
