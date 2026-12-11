import React, { useState, useRef, useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Modal } from '../ui/Modal.js';
import { Button } from '../ui/Button.js';
import { Input } from '../ui/Input.js';
import { api } from '../../api/client.js';
import { formatCurrency } from '../../utils/format.js';
import { useTranslation } from '../../i18n/index.js';
import type { Transaction, DocumentsResponse, GroupDocument } from '../../types/index.js';
import clsx from 'clsx';

export interface ReceiptModalProps {
  isOpen: boolean;
  onClose: () => void;
  groupId: string;
  transaction: Transaction | null;
  currency?: string;
  onUploadSuccess: () => void;
}

export const ReceiptModal: React.FC<ReceiptModalProps> = ({
  isOpen,
  onClose,
  groupId,
  transaction,
  currency = 'IDR',
  onUploadSuccess,
}) => {
  const queryClient = useQueryClient();
  const { t, lang } = useTranslation();
  const [file, setFile] = useState<File | null>(null);
  const [uploadTitle, setUploadTitle] = useState('');
  const [isUploading, setIsUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeDocId, setActiveDocId] = useState<string | null>(null);
  const [renameTitle, setRenameTitle] = useState('');
  const [isSavingRename, setIsSavingRename] = useState(false);
  const [selectedExistingId, setSelectedExistingId] = useState('');
  const [isAttachingExisting, setIsAttachingExisting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const { data: attachedData } = useQuery<DocumentsResponse>({
    queryKey: ['documents', groupId, 'tx', transaction?.id],
    queryFn: () =>
      transaction
        ? api.get(`/api/groups/${groupId}/documents?transactionId=${transaction.id}`)
        : Promise.resolve({
            success: true,
            documents: [],
            stats: { totalCount: 0, linkedCount: 0, unlinkedCount: 0, totalSizeBytes: 0 },
          }),
    enabled: isOpen && !!transaction,
  });

  const { data: unlinkedData } = useQuery<DocumentsResponse>({
    queryKey: ['documents', groupId, 'unlinked'],
    queryFn: () => api.get(`/api/groups/${groupId}/documents?status=UNLINKED`),
    enabled: isOpen && !!transaction,
  });

  const attachedDocs: GroupDocument[] = attachedData?.documents || [];
  const unlinkedDocs: GroupDocument[] = unlinkedData?.documents || [];

  useEffect(() => {
    if (!isOpen) {
      setFile(null);
      setUploadTitle('');
      setError(null);
      setActiveDocId(null);
      setSelectedExistingId('');
      return;
    }
    if (attachedDocs.length > 0) {
      const stillExists = attachedDocs.some((d) => d.id === activeDocId);
      if (!stillExists) {
        setActiveDocId(attachedDocs[0].id);
        setRenameTitle(attachedDocs[0].title);
      }
    } else {
      setActiveDocId(null);
      setRenameTitle('');
    }
  }, [isOpen, attachedDocs, activeDocId]);

  if (!transaction) return null;

  const activeDoc = attachedDocs.find((d) => d.id === activeDocId) || attachedDocs[0] || null;
  const fallbackReceiptUrl = transaction.receiptPath ? `/uploads/${transaction.receiptPath}` : null;
  const activeUrl = activeDoc ? `/uploads/${activeDoc.filePath}` : fallbackReceiptUrl;
  const isPdf = activeDoc
    ? activeDoc.mimeType === 'application/pdf'
    : transaction.receiptPath?.toLowerCase().endsWith('.pdf');

  const invalidateDocs = () => {
    queryClient.invalidateQueries({ queryKey: ['documents', groupId] });
    queryClient.invalidateQueries({ queryKey: ['transactions', groupId] });
    onUploadSuccess();
  };

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file) return;

    setIsUploading(true);
    setError(null);

    const formData = new FormData();
    formData.append('file', file);
    if (uploadTitle.trim()) {
      formData.append('title', uploadTitle.trim());
    }

    try {
      const res = await api.post<{ success: boolean; document?: GroupDocument }>(
        `/api/groups/${groupId}/transactions/${transaction.id}/receipt`,
        formData
      );
      setFile(null);
      setUploadTitle('');
      if (res.document?.id) {
        setActiveDocId(res.document.id);
        setRenameTitle(res.document.title);
      }
      invalidateDocs();
    } catch (err: any) {
      setError(err.message || 'Gagal mengunggah nota/lampiran');
    } finally {
      setIsUploading(false);
    }
  };

  const handleRename = async () => {
    if (!activeDoc || !renameTitle.trim()) return;
    setIsSavingRename(true);
    setError(null);
    try {
      await api.patch(`/api/groups/${groupId}/documents/${activeDoc.id}`, {
        title: renameTitle.trim(),
      });
      invalidateDocs();
    } catch (err: any) {
      setError(err.message || 'Gagal mengubah nama dokumen');
    } finally {
      setIsSavingRename(false);
    }
  };

  const handleUnlinkDoc = async (doc: GroupDocument) => {
    setError(null);
    try {
      await api.patch(`/api/groups/${groupId}/documents/${doc.id}`, {
        transactionId: null,
      });
      invalidateDocs();
    } catch (err: any) {
      setError(err.message || 'Gagal melepas dokumen');
    }
  };

  const handleAttachExisting = async () => {
    if (!selectedExistingId) return;
    setIsAttachingExisting(true);
    setError(null);
    try {
      await api.patch(`/api/groups/${groupId}/documents/${selectedExistingId}`, {
        transactionId: transaction.id,
      });
      setSelectedExistingId('');
      invalidateDocs();
    } catch (err: any) {
      setError(err.message || 'Gagal mengaitkan dokumen');
    } finally {
      setIsAttachingExisting(false);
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

        <div className="text-xs pb-2 border-b border-[#ECEFF2] flex items-center justify-between gap-2">
          <div className="min-w-0 max-w-[320px]">
            <div className="truncate text-[#111827] font-medium">{transaction.description}</div>
            {transaction.conversionNote && (
              <div className="text-[10px] text-[#6B7280] tabular-data truncate">{transaction.conversionNote}</div>
            )}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span className="text-[11px] text-[#6B7280] tabular-data">
              {t('docs.attachmentsCount', { count: attachedDocs.length })}
            </span>
            <span className="tabular-data font-semibold text-[#111827]">{formatCurrency(transaction.totalPrice, currency, lang)}</span>
          </div>
        </div>

        {/* Multi-Attachment Tabs */}
        {attachedDocs.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {attachedDocs.map((doc) => {
              const isSelected = activeDoc?.id === doc.id;
              return (
                <button
                  key={doc.id}
                  type="button"
                  onClick={() => {
                    setActiveDocId(doc.id);
                    setRenameTitle(doc.title);
                  }}
                  className={clsx(
                    'px-2.5 py-1 rounded-[3px] text-xs font-medium border transition-colors max-w-[200px] truncate',
                    isSelected
                      ? 'bg-[#1F2937] text-white border-[#1F2937]'
                      : 'bg-white text-[#374151] border-[#C4CBD4] hover:bg-[#F7F8FA]'
                  )}
                >
                  {doc.title}
                </button>
              );
            })}
          </div>
        )}

        {/* Active Receipt Preview */}
        {activeUrl ? (
          <div className="border border-[#DFE3E8] rounded-[3px] overflow-hidden bg-[#F7F8FA] p-2 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-[#6B7280]">
              <span className="font-medium text-[#374151] truncate max-w-[260px]">
                {activeDoc?.title || t('modal.receiptAttached')}
              </span>
              <div className="flex items-center gap-2">
                <a
                  href={`${activeUrl}?download=1`}
                  className="text-[#1F2937] hover:underline font-medium flex items-center gap-1 text-[11px]"
                >
                  <i className="fa-solid fa-download text-[10px]" />
                  <span>{t('docs.downloadBtn')}</span>
                </a>
                <a
                  href={activeUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="text-[#1F2937] hover:underline font-medium flex items-center gap-1 text-[11px]"
                >
                  <i className="fa-solid fa-arrow-up-right-from-square text-[10px]" />
                  <span>{t('modal.receiptOpenFull')}</span>
                </a>
                {activeDoc && (
                  <button
                    type="button"
                    onClick={() => handleUnlinkDoc(activeDoc)}
                    className="text-[#6B7280] hover:text-[#111827] hover:underline text-[11px]"
                  >
                    {t('docs.unlinkTx')}
                  </button>
                )}
              </div>
            </div>

            <div className="max-h-64 overflow-auto flex items-center justify-center bg-white rounded-[3px] border border-[#DFE3E8]">
              {isPdf ? (
                <iframe src={activeUrl} title="Nota PDF" className="w-full h-64 border-none" />
              ) : (
                <img
                  src={activeUrl}
                  alt={activeDoc?.title || 'Bukti Nota'}
                  className="max-h-64 object-contain"
                />
              )}
            </div>

            {activeDoc && (
              <div className="flex items-center gap-2 pt-1">
                <input
                  type="text"
                  value={renameTitle}
                  onChange={(e) => setRenameTitle(e.target.value)}
                  placeholder={t('docs.titlePlaceholder')}
                  className="flex-1 input-base h-7 text-xs"
                />
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={handleRename}
                  isLoading={isSavingRename}
                >
                  {t('docs.renameSave')}
                </Button>
              </div>
            )}
          </div>
        ) : (
          <div className="p-4 border border-dashed border-[#C4CBD4] rounded-[3px] text-center text-xs text-[#6B7280] bg-[#F7F8FA]">
            <i className="fa-solid fa-receipt text-lg text-[#9CA3AF] mb-1" />
            <p>{t('modal.receiptEmpty')}</p>
          </div>
        )}

        {/* Upload New Attachment */}
        <form onSubmit={handleUpload} className="pt-2 border-t border-[#DFE3E8] space-y-2">
          <label className="block text-[11px] font-semibold text-[#374151] uppercase tracking-[0.03em]">
            {t('modal.receiptUpload')}
          </label>

          <input
            type="file"
            ref={fileInputRef}
            onChange={(e) => {
              const f = e.target.files?.[0] || null;
              setFile(f);
              if (f && !uploadTitle.trim()) {
                setUploadTitle(f.name.replace(/\.[^.]+$/, ''));
              }
            }}
            accept="image/jpeg,image/png,image/webp,application/pdf"
            className="hidden"
          />

          <div className="flex flex-wrap items-center gap-2">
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
              <>
                <div className="flex-1 min-w-[160px]">
                  <Input
                    placeholder={t('docs.titlePlaceholder')}
                    value={uploadTitle}
                    onChange={(e) => setUploadTitle(e.target.value)}
                  />
                </div>
                <Button type="submit" variant="primary" size="sm" isLoading={isUploading}>
                  {t('modal.receiptUploadNow')}
                </Button>
              </>
            )}
          </div>
        </form>

        {/* Attach Existing Unlinked Document from Vault */}
        {unlinkedDocs.length > 0 && (
          <div className="pt-2 border-t border-[#ECEFF2] space-y-1.5">
            <label className="block text-[11px] font-semibold text-[#374151] uppercase tracking-[0.03em]">
              {t('docs.attachExisting')}
            </label>
            <div className="flex items-center gap-2">
              <select
                value={selectedExistingId}
                onChange={(e) => setSelectedExistingId(e.target.value)}
                className="flex-1 input-base"
              >
                <option value="">{t('docs.attachExistingSelect')}</option>
                {unlinkedDocs.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.title}
                  </option>
                ))}
              </select>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={!selectedExistingId}
                isLoading={isAttachingExisting}
                onClick={handleAttachExisting}
              >
                {t('common.add')}
              </Button>
            </div>
          </div>
        )}

        <div className="pt-2.5 border-t border-[#DFE3E8] flex justify-end">
          <Button variant="secondary" size="sm" onClick={onClose}>
            {t('common.close')}
          </Button>
        </div>
      </div>
    </Modal>
  );
};
