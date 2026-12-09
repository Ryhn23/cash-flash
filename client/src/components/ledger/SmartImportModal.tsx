import React, { useState, useRef } from 'react';
import { Modal } from '../ui/Modal.js';
import { Button } from '../ui/Button.js';
import { Input } from '../ui/Input.js';
import { Select } from '../ui/Select.js';
import { api } from '../../api/client.js';
import type { GroupCategory } from '../../types/index.js';
import { formatRupiah, parseRupiahInput } from '../../utils/format.js';
import { useTranslation } from '../../i18n/index.js';
import clsx from 'clsx';

export interface SmartImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  groupId: string;
  categories: GroupCategory[];
  units: string[];
  onSubmit: (data: any) => Promise<void>;
}

export const SmartImportModal: React.FC<SmartImportModalProps> = ({
  isOpen,
  onClose,
  groupId,
  categories,
  units,
  onSubmit,
}) => {
  const [step, setStep] = useState<'UPLOAD' | 'REVIEW'>('UPLOAD');
  const [file, setFile] = useState<File | null>(null);
  const [isScanning, setIsScanning] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [receiptPath, setReceiptPath] = useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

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

  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const { t } = useTranslation();

  const resetState = () => {
    setStep('UPLOAD');
    setFile(null);
    setIsScanning(false);
    setScanError(null);
    setReceiptPath(null);
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
      setPreviewUrl(null);
    }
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
    setSaveError(null);
  };

  const handleClose = () => {
    resetState();
    onClose();
  };

  const handleFileSelect = (selectedFile: File) => {
    setScanError(null);
    if (!['image/png', 'image/jpeg', 'image/jpg', 'image/webp'].includes(selectedFile.type)) {
      setScanError('Format file tidak didukung. Harap unggah gambar JPG, PNG, atau WEBP.');
      return;
    }
    if (selectedFile.size > 15 * 1024 * 1024) {
      setScanError('Ukuran file terlalu besar. Maksimal 15 MB.');
      return;
    }
    setFile(selectedFile);
    const localUrl = URL.createObjectURL(selectedFile);
    setPreviewUrl(localUrl);
  };

  const handleStartScan = async () => {
    if (!file) return;
    setIsScanning(true);
    setScanError(null);

    const formData = new FormData();
    formData.append('file', file);

    try {
      const res = await api.post<{
        success: boolean;
        data: {
          receiptPath: string;
          scanned: {
            txDate: string | null;
            description: string | null;
            quantity: number | null;
            unit: string | null;
            unitPrice: number | null;
            totalPrice: number | null;
            invoiceNumber: string | null;
            rawText?: string;
          };
        };
      }>(`/api/groups/${groupId}/smart-import/scan`, formData);

      const scanned = res.data.scanned;
      setReceiptPath(res.data.receiptPath);

      setTxDate(scanned.txDate || new Date().toISOString().split('T')[0]);
      setDescription(scanned.description || '');

      const scannedQty = scanned.quantity && scanned.quantity > 0 ? scanned.quantity : 1;
      setQuantity(scannedQty);

      if (scanned.unit && units.includes(scanned.unit)) {
        setUnit(scanned.unit);
        setIsCustomUnit(false);
      } else if (scanned.unit) {
        setUnit('CUSTOM');
        setCustomUnit(scanned.unit);
        setIsCustomUnit(true);
      } else {
        setUnit(units[0] || 'Unit');
        setIsCustomUnit(false);
      }

      const scannedTotal = scanned.totalPrice || 0;
      let scannedUnitPrice = scanned.unitPrice || 0;

      if (scannedTotal > 0 && scannedUnitPrice === 0 && scannedQty > 0) {
        scannedUnitPrice = Math.round(scannedTotal / scannedQty);
      } else if (scannedTotal === 0 && scannedUnitPrice > 0 && scannedQty > 0) {
        setTotalPrice(Math.round(scannedUnitPrice * scannedQty));
      }

      setUnitPrice(scannedUnitPrice);
      setTotalPrice(scannedTotal || Math.round(scannedUnitPrice * scannedQty));

      if (scanned.invoiceNumber) {
        setVerificationNote(`Pindai Faktur No: ${scanned.invoiceNumber}`);
      }

      setStep('REVIEW');
    } catch (err: any) {
      setScanError(err.message || 'Gagal memindai gambar faktur');
    } finally {
      setIsScanning(false);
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

  const handleSaveTransaction = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaveError(null);

    if (!description.trim()) {
      setSaveError(t('modal.errDescRequired'));
      return;
    }
    if (quantity <= 0) {
      setSaveError(t('modal.errQtyPositive'));
      return;
    }
    if (totalPrice <= 0) {
      setSaveError(t('modal.errTotalPositive'));
      return;
    }

    const finalUnit = isCustomUnit ? customUnit.trim() || 'Unit' : unit;

    setIsSaving(true);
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
        receiptPath,
      });
      handleClose();
    } catch (err: any) {
      setSaveError(err.message || 'Gagal menyimpan transaksi');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      title={t('modal.smartTitle')}
      maxWidth={step === 'REVIEW' ? '2xl' : 'lg'}
    >
      {step === 'UPLOAD' ? (
        <div className="space-y-3">
          <p className="text-xs text-[#4B5563]">
            {t('modal.smartHint')}
          </p>

          {scanError && (
            <div className="p-2.5 bg-[#F7F8FA] border border-[#DFE3E8] text-[#111827] rounded-[3px] text-xs flex items-center gap-2">
              <i className="fa-solid fa-triangle-exclamation text-[#B91C1C]" />
              <span>{scanError}</span>
            </div>
          )}

          {/* Upload Dropzone */}
          <div
            onClick={() => fileInputRef.current?.click()}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              if (e.dataTransfer.files?.[0]) {
                handleFileSelect(e.dataTransfer.files[0]);
              }
            }}
            className={clsx(
              'border border-dashed rounded-[3px] p-6 text-center cursor-pointer transition-colors',
              file ? 'border-[#1F2937] bg-[#ECEEF2]/40' : 'border-[#C4CBD4] hover:border-[#1F2937] bg-[#F7F8FA]'
            )}
          >
            <input
              type="file"
              ref={fileInputRef}
              onChange={(e) => {
                if (e.target.files?.[0]) {
                  handleFileSelect(e.target.files[0]);
                }
              }}
              accept="image/png,image/jpeg,image/jpg,image/webp"
              className="hidden"
            />
            {file ? (
              <div className="space-y-1.5">
                <i className="fa-solid fa-file-image text-2xl text-[#1F2937]" />
                <p className="text-xs font-semibold text-[#111827]">{file.name}</p>
                <p className="text-[11px] text-[#6B7280] tabular-data">
                  {(file.size / 1024).toFixed(1)} KB &bull; Klik untuk ganti file
                </p>
              </div>
            ) : (
              <div className="space-y-1.5">
                <i className="fa-solid fa-cloud-arrow-up text-2xl text-[#9CA3AF]" />
                <p className="text-xs font-semibold text-[#111827]">{t('modal.smartDrop')}</p>
                <p className="text-[11px] text-[#6B7280]">{t('modal.smartFormats')}</p>
              </div>
            )}
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-[#DFE3E8]">
            <Button type="button" variant="secondary" size="sm" onClick={handleClose} disabled={isScanning}>
              {t('common.cancel')}
            </Button>
            <Button
              type="button"
              variant="primary"
              size="sm"
              onClick={handleStartScan}
              disabled={!file || isScanning}
              isLoading={isScanning}
              icon="fa-solid fa-magnifying-glass"
            >
              {isScanning ? t('modal.smartScanningBtn') : t('modal.smartScanBtn')}
            </Button>
          </div>
        </div>
      ) : (
        /* Review Step */
        <form onSubmit={handleSaveTransaction} className="space-y-3">
          <div className="bg-[#F7F8FA] border border-[#DFE3E8] px-3 py-2 rounded-[3px] text-xs text-[#111827] flex items-center justify-between">
            <div className="flex items-center gap-2">
              <i className="fa-solid fa-circle-check text-xs text-[#15803D]" />
              <span>{t('modal.smartReviewHint')}</span>
            </div>
            <button
              type="button"
              onClick={() => setStep('UPLOAD')}
              className="text-xs font-semibold underline hover:text-[#374151]"
            >
              {t('modal.smartChangeImg')}
            </button>
          </div>

          {saveError && (
            <div className="p-2.5 bg-[#F7F8FA] border border-[#DFE3E8] text-[#111827] rounded-[3px] text-xs flex items-center gap-2">
              <i className="fa-solid fa-triangle-exclamation text-[#B91C1C]" />
              <span>{saveError}</span>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Left: Receipt Preview */}
            <div className="border border-[#DFE3E8] rounded-[3px] p-2 bg-[#F7F8FA] flex flex-col items-center justify-center min-h-[280px] max-h-[440px] overflow-hidden">
              <span className="text-[10px] font-semibold text-[#6B7280] uppercase tracking-wider mb-2 self-start">
                {t('modal.smartPreview')}
              </span>
              {previewUrl ? (
                <div className="relative w-full h-full flex items-center justify-center overflow-auto max-h-[380px]">
                  <img
                    src={previewUrl}
                    alt="Lampiran Faktur"
                    className="max-h-[360px] max-w-full object-contain rounded-[3px] border border-[#DFE3E8]"
                  />
                </div>
              ) : (
                <p className="text-xs text-[#6B7280]">Tidak ada gambar pratinjau</p>
              )}
            </div>

            {/* Right: Editable Transaction Details */}
            <div className="space-y-2.5">
              <div className="grid grid-cols-2 gap-2">
                <Input
                  label={t('modal.txDate')}
                  type="date"
                  value={txDate}
                  onChange={(e) => setTxDate(e.target.value)}
                  required
                />
                <Select
                  label={t('modal.txType')}
                  value={type}
                  onChange={(e) => setType(e.target.value as 'EXPENSE' | 'INCOME')}
                >
                  <option value="EXPENSE">{t('ledger.typeExpense')}</option>
                  <option value="INCOME">{t('ledger.typeIncome')}</option>
                </Select>
              </div>

              <Select
                label={t('modal.txCategory')}
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
              >
                <option value="">{t('modal.txCategorySelect')}</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>

              <Input
                label={t('modal.txDesc')}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder={t('modal.txDescPlaceholder')}
                required
              />

              <div className="grid grid-cols-2 gap-2">
                <Input
                  label={t('modal.qty')}
                  type="number"
                  step="any"
                  min="0.01"
                  value={quantity}
                  onChange={(e) => handleQuantityChange(parseFloat(e.target.value) || 0)}
                  required
                />

                <Select
                  label={t('modal.unit')}
                  value={unit}
                  onChange={(e) => {
                    const val = e.target.value;
                    setUnit(val);
                    setIsCustomUnit(val === 'CUSTOM');
                  }}
                >
                  {units.map((u) => (
                    <option key={u} value={u}>
                      {u}
                    </option>
                  ))}
                  <option value="CUSTOM">{t('modal.unitCustomOption')}</option>
                </Select>
              </div>

              {isCustomUnit && (
                <Input
                  label={t('modal.unit')}
                  value={customUnit}
                  onChange={(e) => setCustomUnit(e.target.value)}
                  placeholder={t('modal.unitCustomPlaceholder')}
                  required
                />
              )}

              {/* Mode switch & Pricing */}
              <div className="bg-[#F7F8FA] p-2.5 rounded-[3px] border border-[#DFE3E8] space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-[#374151]">{t('modal.calcMethod')}</span>
                  <div className="flex gap-1 text-[11px]">
                    <button
                      type="button"
                      onClick={() => handleModeSwitch('FORWARD')}
                      className={clsx(
                        'px-2 py-0.5 rounded-[2px] font-medium transition-colors',
                        calcMode === 'FORWARD'
                          ? 'bg-[#1F2937] text-white'
                          : 'bg-white text-[#4B5563] border border-[#C4CBD4]'
                      )}
                    >
                      {t('modal.calcForward')}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleModeSwitch('REVERSE')}
                      className={clsx(
                        'px-2 py-0.5 rounded-[2px] font-medium transition-colors',
                        calcMode === 'REVERSE'
                          ? 'bg-[#1F2937] text-white'
                          : 'bg-white text-[#4B5563] border border-[#C4CBD4]'
                      )}
                    >
                      {t('modal.calcReverse')}
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[10px] font-semibold text-[#374151] uppercase mb-1">
                      {t('modal.unitPrice')} (Rp)
                    </label>
                    <input
                      type="text"
                      readOnly={calcMode === 'REVERSE'}
                      value={formatRupiah(unitPrice)}
                      onChange={(e) => handleUnitPriceChange(parseRupiahInput(e.target.value))}
                      className={clsx(
                        'w-full input-base tabular-data',
                        calcMode === 'REVERSE' && 'bg-[#ECEEF2] text-[#4B5563] cursor-not-allowed'
                      )}
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] font-semibold text-[#374151] uppercase mb-1">
                      {t('modal.totalPrice')} (Rp) *
                    </label>
                    <input
                      type="text"
                      readOnly={calcMode === 'FORWARD'}
                      value={formatRupiah(totalPrice)}
                      onChange={(e) => handleTotalPriceChange(parseRupiahInput(e.target.value))}
                      className={clsx(
                        'w-full input-base tabular-data font-semibold text-[#111827]',
                        calcMode === 'FORWARD' && 'bg-[#ECEEF2] cursor-not-allowed'
                      )}
                    />
                  </div>
                </div>
              </div>

              <Input
                label={t('modal.notes')}
                value={verificationNote}
                onChange={(e) => setVerificationNote(e.target.value)}
                placeholder={t('modal.notesPlaceholder')}
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2.5 border-t border-[#DFE3E8]">
            <Button type="button" variant="secondary" size="sm" onClick={handleClose} disabled={isSaving}>
              {t('common.cancel')}
            </Button>
            <Button
              type="submit"
              variant="primary"
              size="sm"
              isLoading={isSaving}
              icon="fa-solid fa-check"
            >
              {t('modal.smartSaveBtn')}
            </Button>
          </div>
        </form>
      )}
    </Modal>
  );
};
