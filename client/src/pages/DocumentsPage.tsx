import React, { useState, useRef, useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../api/client.js';
import { useAppStore } from '../store/useAppStore.js';
import type {
  DocumentsResponse,
  GroupDocument,
  Transaction,
  GroupCategory,
  GroupProgram,
  FundingSource,
  CashAccount,
} from '../types/index.js';
import { Button } from '../components/ui/Button.js';
import { Input } from '../components/ui/Input.js';
import { Modal } from '../components/ui/Modal.js';
import { TablePagination } from '../components/ui/TablePagination.js';
import { TransactionModal } from '../components/ledger/TransactionModal.js';
import { formatCurrency, formatDateIndo } from '../utils/format.js';
import { useTranslation } from '../i18n/index.js';
import clsx from 'clsx';

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 KB';
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatMimeShort(mime: string): string {
  if (mime === 'application/pdf') return 'PDF';
  if (mime === 'image/png') return 'PNG';
  if (mime === 'image/webp') return 'WEBP';
  return 'JPG';
}

export const DocumentsPage: React.FC = () => {
  const queryClient = useQueryClient();
  const { activeGroup, user, setActiveTab } = useAppStore();
  const { t, lang } = useTranslation();

  const canEdit =
    activeGroup?.userRole === 'GROUP_MANAGER' ||
    activeGroup?.userRole === 'EDITOR' ||
    user?.systemRole === 'SUPER_ADMIN';

  // Filters & view state
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'LINKED' | 'UNLINKED'>('ALL');
  const [monthFilter, setMonthFilter] = useState('');
  const [viewMode, setViewMode] = useState<'TABLE' | 'GALLERY'>('TABLE');
  const [pageIndex, setPageIndex] = useState(0);
  const [pageSize, setPageSize] = useState(10);

  // Upload modal state
  const [isUploadOpen, setIsUploadOpen] = useState(false);
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadTitle, setUploadTitle] = useState('');
  const [uploadNote, setUploadNote] = useState('');
  const [uploadTxId, setUploadTxId] = useState('');
  const [isUploading, setIsUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Detail / Rename / Link modal state
  const [selectedDoc, setSelectedDoc] = useState<GroupDocument | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editNote, setEditNote] = useState('');
  const [editTxId, setEditTxId] = useState('');
  const [isSavingEdit, setIsSavingEdit] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  // Create transaction from document modal
  const [createTxDoc, setCreateTxDoc] = useState<GroupDocument | null>(null);

  // Fetch documents
  const { data: docsData, isLoading } = useQuery<DocumentsResponse>({
    queryKey: ['documents', activeGroup?.id],
    queryFn: () =>
      activeGroup
        ? api.get(`/api/groups/${activeGroup.id}/documents`)
        : Promise.resolve({
            success: true,
            documents: [],
            stats: { totalCount: 0, linkedCount: 0, unlinkedCount: 0, totalSizeBytes: 0 },
          }),
    enabled: !!activeGroup,
  });

  // Fetch group transactions (for linking dropdown & create-tx modal)
  const { data: txData } = useQuery<{ success: boolean; transactions: Transaction[] }>({
    queryKey: ['transactions', activeGroup?.id],
    queryFn: () =>
      activeGroup
        ? api.get(`/api/groups/${activeGroup.id}/transactions`)
        : Promise.resolve({ success: true, transactions: [] }),
    enabled: !!activeGroup,
  });

  const { data: catData } = useQuery<{ success: boolean; categories: GroupCategory[] }>({
    queryKey: ['group-categories', activeGroup?.id],
    queryFn: () =>
      activeGroup
        ? api.get(`/api/groups/${activeGroup.id}/categories`)
        : Promise.resolve({ success: true, categories: [] }),
    enabled: !!activeGroup && !!createTxDoc,
  });

  const { data: progData } = useQuery<{ success: boolean; programs: GroupProgram[] }>({
    queryKey: ['group-programs', activeGroup?.id],
    queryFn: () =>
      activeGroup
        ? api.get(`/api/groups/${activeGroup.id}/programs`)
        : Promise.resolve({ success: true, programs: [] }),
    enabled: !!activeGroup && !!createTxDoc,
  });

  const { data: fundData } = useQuery<{ success: boolean; fundingSources: FundingSource[] }>({
    queryKey: ['group-funding-sources', activeGroup?.id],
    queryFn: () =>
      activeGroup
        ? api.get(`/api/groups/${activeGroup.id}/funding-sources`)
        : Promise.resolve({ success: true, fundingSources: [] }),
    enabled: !!activeGroup && !!createTxDoc,
  });

  const { data: unitData } = useQuery<{ success: boolean; units: string[] }>({
    queryKey: ['group-units', activeGroup?.id],
    queryFn: () =>
      activeGroup
        ? api.get(`/api/groups/${activeGroup.id}/units`)
        : Promise.resolve({ success: true, units: [] }),
    enabled: !!activeGroup && !!createTxDoc,
  });

  const { data: accountsData } = useQuery<{ success: boolean; accounts: CashAccount[] }>({
    queryKey: ['accounts', activeGroup?.id],
    queryFn: () =>
      activeGroup
        ? api.get(`/api/groups/${activeGroup.id}/accounts`)
        : Promise.resolve({ success: true, accounts: [] }),
    enabled: !!activeGroup && !!createTxDoc,
  });

  const allDocs = docsData?.documents || [];
  const stats = docsData?.stats || { totalCount: 0, linkedCount: 0, unlinkedCount: 0, totalSizeBytes: 0 };
  const transactions = txData?.transactions || [];

  const filteredDocs = useMemo(() => {
    const kw = search.trim().toLowerCase();
    return allDocs.filter((d) => {
      if (statusFilter === 'LINKED' && !d.transactionId) return false;
      if (statusFilter === 'UNLINKED' && d.transactionId) return false;
      if (monthFilter) {
        const ref = d.txDate || d.createdAt;
        if (!ref.startsWith(monthFilter)) return false;
      }
      if (kw) {
        const mTitle = d.title.toLowerCase().includes(kw);
        const mTx = d.txDescription?.toLowerCase().includes(kw) || false;
        const mNote = d.note?.toLowerCase().includes(kw) || false;
        if (!mTitle && !mTx && !mNote) return false;
      }
      return true;
    });
  }, [allDocs, search, statusFilter, monthFilter]);

  const visibleDocs = filteredDocs.slice(pageIndex * pageSize, (pageIndex + 1) * pageSize);

  if (!activeGroup) {
    return (
      <div className="bg-[#F4F5F7] min-h-[calc(100vh-48px)] p-4 flex items-center justify-center">
        <div className="bg-white border border-[#DFE3E8] rounded-[4px] p-6 text-center max-w-sm w-full">
          <i className="fa-solid fa-folder-open text-2xl text-[#9CA3AF] mb-3" />
          <h3 className="text-sm font-semibold text-[#111827]">{t('common.noGroupActiveTitle')}</h3>
          <p className="text-[13px] text-[#6B7280] mt-1">{t('common.noGroupMemberDesc')}</p>
        </div>
      </div>
    );
  }

  const invalidateAll = () => {
    queryClient.invalidateQueries({ queryKey: ['documents', activeGroup.id] });
    queryClient.invalidateQueries({ queryKey: ['transactions', activeGroup.id] });
    queryClient.invalidateQueries({ queryKey: ['analytics', activeGroup.id] });
  };

  const handleOpenDetail = (doc: GroupDocument) => {
    setSelectedDoc(doc);
    setEditTitle(doc.title);
    setEditNote(doc.note || '');
    setEditTxId(doc.transactionId || '');
    setEditError(null);
  };

  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uploadFile) return;

    setIsUploading(true);
    setUploadError(null);
    const formData = new FormData();
    formData.append('file', uploadFile);
    if (uploadTitle.trim()) formData.append('title', uploadTitle.trim());
    if (uploadNote.trim()) formData.append('note', uploadNote.trim());
    if (uploadTxId) formData.append('transactionId', uploadTxId);

    try {
      await api.post(`/api/groups/${activeGroup.id}/documents`, formData);
      setIsUploadOpen(false);
      setUploadFile(null);
      setUploadTitle('');
      setUploadNote('');
      setUploadTxId('');
      invalidateAll();
    } catch (err: any) {
      setUploadError(err.message || 'Gagal mengunggah dokumen');
    } finally {
      setIsUploading(false);
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDoc || !editTitle.trim()) return;

    setIsSavingEdit(true);
    setEditError(null);
    try {
      await api.patch(`/api/groups/${activeGroup.id}/documents/${selectedDoc.id}`, {
        title: editTitle.trim(),
        note: editNote.trim() || null,
        transactionId: editTxId || null,
      });
      setSelectedDoc(null);
      invalidateAll();
    } catch (err: any) {
      setEditError(err.message || 'Gagal menyimpan dokumen');
    } finally {
      setIsSavingEdit(false);
    }
  };

  const handleDeleteDoc = async (doc: GroupDocument) => {
    if (!confirm(t('docs.confirmDelete', { title: doc.title }))) return;
    try {
      await api.delete(`/api/groups/${activeGroup.id}/documents/${doc.id}`);
      if (selectedDoc?.id === doc.id) setSelectedDoc(null);
      invalidateAll();
    } catch (err: any) {
      alert(err.message || 'Gagal menghapus dokumen');
    }
  };

  const handleExportExcel = () => {
    const params = new URLSearchParams();
    if (statusFilter !== 'ALL') params.set('status', statusFilter);
    if (monthFilter) params.set('month', monthFilter);
    if (search.trim()) params.set('search', search.trim());
    const qs = params.toString();
    window.location.href = `/api/groups/${activeGroup.id}/documents/export${qs ? `?${qs}` : ''}`;
  };

  const handleCreateTxSubmit = async (payload: any) => {
    await api.post(`/api/groups/${activeGroup.id}/transactions`, payload);
    setCreateTxDoc(null);
    invalidateAll();
  };

  return (
    <div className="flex flex-col">
      {/* Control Strip */}
      <div className="bg-[#F7F8FA] border-b border-[#DFE3E8] px-3 sm:px-4 py-2 flex flex-wrap items-center justify-between gap-2">
        <div className="w-full md:w-auto flex items-center flex-wrap gap-1.5">
          <div className="relative w-full sm:w-56">
            <i className="fa-solid fa-magnifying-glass absolute left-2.5 top-1/2 -translate-y-1/2 text-[11px] text-[#9CA3AF]" />
            <input
              type="text"
              placeholder={t('docs.searchPlaceholder')}
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPageIndex(0);
              }}
              className="w-full h-9 md:h-8 pl-7 pr-6 rounded-[3px] border border-[#C4CBD4] bg-white text-[13px] text-[#111827] placeholder:text-[#9CA3AF] focus:outline-none focus:border-[#1F2937]"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value as any);
              setPageIndex(0);
            }}
            aria-label="Filter Status Dokumen"
            className="h-7 px-2 rounded-[3px] border border-[#C4CBD4] bg-white text-xs font-medium text-[#111827] focus:outline-none cursor-pointer"
          >
            <option value="ALL">{t('docs.filterAll')}</option>
            <option value="LINKED">{t('docs.filterLinked')}</option>
            <option value="UNLINKED">{t('docs.filterUnlinked')}</option>
          </select>

          <input
            type="month"
            value={monthFilter}
            onChange={(e) => {
              setMonthFilter(e.target.value);
              setPageIndex(0);
            }}
            aria-label={t('reports.monthLabel')}
            className="h-7 px-2 rounded-[3px] border border-[#C4CBD4] bg-white text-xs tabular-data text-[#111827] focus:outline-none"
          />

          <div className="inline-flex items-center bg-white p-0.5 rounded-[3px] border border-[#C4CBD4] text-xs">
            <button
              type="button"
              onClick={() => setViewMode('TABLE')}
              className={clsx(
                'px-2 py-0.5 rounded-[2px] font-medium transition-colors',
                viewMode === 'TABLE' ? 'bg-[#1F2937] text-white' : 'text-[#4B5563] hover:text-[#111827]'
              )}
            >
              {t('docs.viewTable')}
            </button>
            <button
              type="button"
              onClick={() => setViewMode('GALLERY')}
              className={clsx(
                'px-2 py-0.5 rounded-[2px] font-medium transition-colors',
                viewMode === 'GALLERY' ? 'bg-[#1F2937] text-white' : 'text-[#4B5563] hover:text-[#111827]'
              )}
            >
              {t('docs.viewGallery')}
            </button>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <Button
            variant="ghost"
            size="sm"
            onClick={handleExportExcel}
            icon="fa-solid fa-file-excel"
          >
            {t('docs.exportExcel')}
          </Button>

          {canEdit && (
            <Button
              variant="primary"
              size="sm"
              onClick={() => {
                setUploadFile(null);
                setUploadTitle('');
                setUploadNote('');
                setUploadTxId('');
                setUploadError(null);
                setIsUploadOpen(true);
              }}
              icon="fa-solid fa-plus"
            >
              {t('docs.uploadBtn')}
            </Button>
          )}
        </div>
      </div>

      {/* Main Canvas */}
      <div className="bg-[#F4F5F7] p-3 sm:p-4 space-y-3 min-h-[calc(100vh-88px)]">
        {/* Telemetry Row */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="bg-white border border-[#DFE3E8] rounded-[4px] px-4 py-3">
            <span className="label-sm">{t('docs.tileTotal')}</span>
            <div className="text-lg sm:text-xl font-semibold tabular-data text-[#111827] mt-1">
              {stats.totalCount}
            </div>
          </div>
          <div className="bg-white border border-[#DFE3E8] rounded-[4px] px-4 py-3">
            <span className="label-sm">{t('docs.tileLinked')}</span>
            <div className="text-lg sm:text-xl font-semibold tabular-data text-[#111827] mt-1">
              {stats.linkedCount}
            </div>
          </div>
          <div className="bg-white border border-[#DFE3E8] rounded-[4px] px-4 py-3">
            <span className="label-sm">{t('docs.tileUnlinked')}</span>
            <div className="text-lg sm:text-xl font-semibold tabular-data text-[#111827] mt-1">
              {stats.unlinkedCount}
            </div>
          </div>
          <div className="bg-white border border-[#DFE3E8] rounded-[4px] px-4 py-3">
            <span className="label-sm">{t('docs.tileSize')}</span>
            <div className="text-lg sm:text-xl font-semibold tabular-data text-[#111827] mt-1">
              {formatBytes(stats.totalSizeBytes)}
            </div>
          </div>
        </div>

        {/* Content Panel */}
        <div className="bg-white border border-[#DFE3E8] rounded-[4px] overflow-hidden">
          <div className="px-4 py-2.5 border-b border-[#DFE3E8] bg-white flex items-center justify-between">
            <h2 className="text-xs font-semibold uppercase tracking-[0.04em] text-[#374151]">
              {t('nav.documentsTitle')}
            </h2>
            <span className="text-xs text-[#6B7280] tabular-data">{filteredDocs.length}</span>
          </div>

          {isLoading ? (
            <div className="py-16 flex flex-col items-center justify-center text-[#6B7280]">
              <i className="fa-solid fa-circle-notch fa-spin text-lg text-[#1F2937] mb-2" />
              <span className="text-xs">{t('common.loading')}</span>
            </div>
          ) : visibleDocs.length === 0 ? (
            <div className="py-16 text-center text-xs text-[#6B7280]">{t('docs.empty')}</div>
          ) : viewMode === 'TABLE' ? (
            <>
              {/* Mobile Document Card List (< md) */}
              <div className="md:hidden divide-y divide-[#ECEFF2]">
                {visibleDocs.map((doc) => (
                  <div key={doc.id} className="p-3 bg-white space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => handleOpenDetail(doc)}
                        className="text-left font-medium text-[13px] text-[#111827] hover:underline break-words flex-1"
                      >
                        {doc.title}
                      </button>
                      <span className="text-xs font-medium text-[#6B7280] tabular-data shrink-0">
                        {formatMimeShort(doc.mimeType)} &bull; {formatBytes(doc.fileSize)}
                      </span>
                    </div>

                    <div className="text-[11px] text-[#6B7280] flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span>{doc.uploaderName || '-'}</span>
                      <span>&bull;</span>
                      <span>{formatDateIndo(doc.createdAt, lang)}</span>
                    </div>

                    <div className="text-xs">
                      {doc.transactionId ? (
                        <button
                          type="button"
                          onClick={() => setActiveTab('ledger')}
                          className="text-left text-[#111827] hover:underline break-words"
                        >
                          {doc.txDate} &bull; {doc.txDescription}
                        </button>
                      ) : (
                        <span className="text-[#6B7280]">{t('docs.unlinkedLabel')}</span>
                      )}
                    </div>

                    <div className="pt-2 border-t border-[#F3F4F6] flex flex-wrap items-center justify-between gap-2">
                      <div>
                        {!doc.transactionId && canEdit && (
                          <button
                            type="button"
                            onClick={() => setCreateTxDoc(doc)}
                            className="h-8 px-2.5 text-xs font-medium text-[#111827] bg-white hover:bg-[#ECEEF2] border border-[#C4CBD4] rounded-[3px] transition-colors"
                          >
                            {t('docs.createTxFromDoc')}
                          </button>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleOpenDetail(doc)}
                          aria-label={t('docs.previewTitle')}
                          className="w-8 h-8 rounded-[3px] text-[#4B5563] hover:text-[#111827] hover:bg-[#ECEEF2] flex items-center justify-center"
                        >
                          <i className="fa-solid fa-eye text-xs" />
                        </button>
                        <a
                          href={`/uploads/${doc.filePath}?download=1`}
                          aria-label={t('docs.downloadBtn')}
                          className="w-8 h-8 rounded-[3px] text-[#4B5563] hover:text-[#111827] hover:bg-[#ECEEF2] flex items-center justify-center"
                        >
                          <i className="fa-solid fa-download text-xs" />
                        </a>
                        {canEdit && (
                          <button
                            type="button"
                            onClick={() => handleDeleteDoc(doc)}
                            aria-label={t('common.delete')}
                            className="w-8 h-8 rounded-[3px] text-[#6B7280] hover:text-[#111827] hover:bg-[#ECEEF2] flex items-center justify-center"
                          >
                            <i className="fa-regular fa-trash-can text-xs" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              <div tabIndex={0} role="region" aria-label={t('nav.documentsTitle')} className="hidden md:block overflow-x-auto">
                <table className="w-full text-left text-[13px] border-collapse">
                <thead>
                  <tr className="h-9 bg-[#F7F8FA] border-b border-[#DFE3E8]">
                    <th className="px-3 w-10 text-center label-sm whitespace-nowrap">#</th>
                    <th className="px-3 label-sm whitespace-nowrap">{t('docs.colTitle')}</th>
                    <th className="px-3 label-sm whitespace-nowrap">{t('docs.colType')}</th>
                    <th className="px-3 text-right label-sm whitespace-nowrap">{t('docs.colSize')}</th>
                    <th className="px-3 label-sm whitespace-nowrap">{t('docs.colLinkedTx')}</th>
                    <th className="px-3 label-sm whitespace-nowrap">{t('docs.colUploader')}</th>
                    <th className="px-3 text-right label-sm whitespace-nowrap">{t('ledger.colAction')}</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleDocs.map((doc, idx) => (
                    <tr
                      key={doc.id}
                      className="h-10 border-b border-[#ECEFF2] last:border-b-0 hover:bg-[#F7F8FA] transition-colors"
                    >
                      <td className="px-3 text-center tabular-data text-[#6B7280]">
                        {pageIndex * pageSize + idx + 1}
                      </td>
                      <td className="px-3 font-medium text-[#111827]">
                        <button
                          type="button"
                          onClick={() => handleOpenDetail(doc)}
                          className="text-left hover:underline font-medium text-[#111827] truncate max-w-xs block"
                        >
                          {doc.title}
                        </button>
                      </td>
                      <td className="px-3 text-[#4B5563] tabular-data">
                        {formatMimeShort(doc.mimeType)}
                      </td>
                      <td className="px-3 text-right tabular-data text-[#4B5563]">
                        {formatBytes(doc.fileSize)}
                      </td>
                      <td className="px-3">
                        {doc.transactionId ? (
                          <button
                            type="button"
                            onClick={() => setActiveTab('ledger')}
                            className="text-left text-[#111827] hover:underline truncate max-w-[220px] block"
                          >
                            {doc.txDate} &bull; {doc.txDescription}
                          </button>
                        ) : (
                          <span className="text-[#6B7280]">{t('docs.unlinkedLabel')}</span>
                        )}
                      </td>
                      <td className="px-3 text-[#6B7280] whitespace-nowrap">
                        {doc.uploaderName || '-'} &bull; {formatDateIndo(doc.createdAt, lang)}
                      </td>
                      <td className="px-3 text-right whitespace-nowrap">
                        <div className="flex items-center justify-end gap-1">
                          {!doc.transactionId && canEdit && (
                            <button
                              type="button"
                              onClick={() => setCreateTxDoc(doc)}
                              className="h-6 px-2 text-[11px] font-medium text-[#111827] bg-white hover:bg-[#ECEEF2] border border-[#C4CBD4] rounded-[3px] transition-colors"
                            >
                              {t('docs.createTxFromDoc')}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleOpenDetail(doc)}
                            title={t('docs.previewTitle')}
                            className="w-6 h-6 rounded-[3px] text-[#6B7280] hover:text-[#111827] hover:bg-[#ECEEF2] flex items-center justify-center"
                          >
                            <i className="fa-solid fa-eye text-[11px]" />
                          </button>
                          <a
                            href={`/uploads/${doc.filePath}?download=1`}
                            title={t('docs.downloadBtn')}
                            className="w-6 h-6 rounded-[3px] text-[#6B7280] hover:text-[#111827] hover:bg-[#ECEEF2] flex items-center justify-center"
                          >
                            <i className="fa-solid fa-download text-[11px]" />
                          </a>
                          {canEdit && (
                            <button
                              type="button"
                              onClick={() => handleDeleteDoc(doc)}
                              title={t('common.delete')}
                              className="w-6 h-6 rounded-[3px] text-[#9CA3AF] hover:text-[#111827] hover:bg-[#ECEEF2] flex items-center justify-center"
                            >
                              <i className="fa-regular fa-trash-can text-[11px]" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              </div>
            </>
          ) : (
            <div className="p-3 grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
              {visibleDocs.map((doc) => {
                const isPdf = doc.mimeType === 'application/pdf';
                return (
                  <div
                    key={doc.id}
                    className="border border-[#DFE3E8] rounded-[4px] bg-white overflow-hidden flex flex-col"
                  >
                    <button
                      type="button"
                      onClick={() => handleOpenDetail(doc)}
                      className="h-36 bg-[#F7F8FA] border-b border-[#DFE3E8] flex items-center justify-center overflow-hidden"
                    >
                      {isPdf ? (
                        <i className="fa-regular fa-file-pdf text-3xl text-[#6B7280]" />
                      ) : (
                        <img
                          src={`/uploads/${doc.filePath}`}
                          alt={doc.title}
                          className="w-full h-full object-cover"
                        />
                      )}
                    </button>
                    <div className="p-2.5 flex-1 flex flex-col justify-between gap-2">
                      <div>
                        <div className="text-xs font-semibold text-[#111827] truncate" title={doc.title}>
                          {doc.title}
                        </div>
                        <div className="text-[11px] text-[#6B7280] truncate mt-0.5">
                          {doc.transactionId
                            ? `${doc.txDate} • ${formatCurrency(doc.txTotalPrice || 0, activeGroup.currency || 'IDR', lang)}`
                            : t('docs.unlinkedLabel')}
                        </div>
                      </div>
                      <div className="flex items-center justify-between pt-1.5 border-t border-[#ECEFF2] text-[11px] text-[#6B7280]">
                        <span className="tabular-data">
                          {formatMimeShort(doc.mimeType)} &bull; {formatBytes(doc.fileSize)}
                        </span>
                        <div className="flex items-center gap-1">
                          <a
                            href={`/uploads/${doc.filePath}?download=1`}
                            className="p-1 hover:text-[#111827]"
                            title={t('docs.downloadBtn')}
                          >
                            <i className="fa-solid fa-download text-[11px]" />
                          </a>
                          {canEdit && (
                            <button
                              type="button"
                              onClick={() => handleDeleteDoc(doc)}
                              className="p-1 hover:text-[#111827]"
                              title={t('common.delete')}
                            >
                              <i className="fa-regular fa-trash-can text-[11px]" />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <TablePagination
            totalItems={filteredDocs.length}
            pageIndex={pageIndex}
            pageSize={pageSize}
            pageSizeOptions={[10, 25, 50]}
            onPageChange={setPageIndex}
            onPageSizeChange={setPageSize}
          />
        </div>
      </div>

      {/* Upload Document Modal */}
      <Modal
        isOpen={isUploadOpen}
        onClose={() => setIsUploadOpen(false)}
        title={t('docs.uploadModalTitle')}
        maxWidth="md"
      >
        <form onSubmit={handleUploadSubmit} className="space-y-3">
          {uploadError && (
            <div className="p-2.5 bg-[#F7F8FA] border border-[#DFE3E8] text-[#111827] rounded-[3px] text-xs flex items-center gap-2">
              <i className="fa-solid fa-triangle-exclamation text-[#B91C1C]" />
              <span>{uploadError}</span>
            </div>
          )}

          <div>
            <input
              type="file"
              ref={fileInputRef}
              onChange={(e) => {
                const f = e.target.files?.[0] || null;
                setUploadFile(f);
                if (f && !uploadTitle.trim()) {
                  setUploadTitle(f.name.replace(/\.[^.]+$/, ''));
                }
              }}
              accept="image/jpeg,image/png,image/webp,application/pdf"
              className="hidden"
            />
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => fileInputRef.current?.click()}
              icon="fa-solid fa-paperclip"
              className="w-full justify-center"
            >
              {uploadFile ? uploadFile.name : t('modal.receiptChoose')}
            </Button>
          </div>

          <Input
            label={t('docs.titleLabel')}
            placeholder={t('docs.titlePlaceholder')}
            value={uploadTitle}
            onChange={(e) => setUploadTitle(e.target.value)}
            required
          />

          <div>
            <label className="block text-[11px] font-semibold text-[#374151] uppercase tracking-[0.03em] mb-1">
              {t('docs.linkTxLabel')}
            </label>
            <select
              value={uploadTxId}
              onChange={(e) => setUploadTxId(e.target.value)}
              className="w-full input-base"
            >
              <option value="">{t('docs.linkTxNone')}</option>
              {transactions.map((tx) => (
                <option key={tx.id} value={tx.id}>
                  {tx.txDate} &bull; {tx.description} ({formatCurrency(tx.totalPrice, activeGroup.currency || 'IDR', lang)})
                </option>
              ))}
            </select>
          </div>

          <Input
            label={t('modal.notes')}
            placeholder={t('modal.notesPlaceholder')}
            value={uploadNote}
            onChange={(e) => setUploadNote(e.target.value)}
          />

          <div className="pt-2 border-t border-[#DFE3E8] flex justify-end gap-2">
            <Button type="button" variant="secondary" size="sm" onClick={() => setIsUploadOpen(false)}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" variant="primary" size="sm" disabled={!uploadFile} isLoading={isUploading}>
              {t('docs.uploadBtn')}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Detail / Rename / Link Modal */}
      <Modal
        isOpen={!!selectedDoc}
        onClose={() => setSelectedDoc(null)}
        title={t('docs.previewTitle')}
        maxWidth="xl"
      >
        {selectedDoc && (
          <form onSubmit={handleSaveEdit} className="space-y-3">
            {editError && (
              <div className="p-2.5 bg-[#F7F8FA] border border-[#DFE3E8] text-[#111827] rounded-[3px] text-xs flex items-center gap-2">
                <i className="fa-solid fa-triangle-exclamation text-[#B91C1C]" />
                <span>{editError}</span>
              </div>
            )}

            <div className="max-h-72 overflow-auto flex items-center justify-center bg-[#F7F8FA] rounded-[3px] border border-[#DFE3E8] p-2">
              {selectedDoc.mimeType === 'application/pdf' ? (
                <iframe
                  src={`/uploads/${selectedDoc.filePath}`}
                  title={selectedDoc.title}
                  className="w-full h-64 border-none"
                />
              ) : (
                <img
                  src={`/uploads/${selectedDoc.filePath}`}
                  alt={selectedDoc.title}
                  className="max-h-64 object-contain"
                />
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Input
                label={t('docs.titleLabel')}
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
                disabled={!canEdit}
                required
              />
              <Input
                label={t('modal.notes')}
                value={editNote}
                onChange={(e) => setEditNote(e.target.value)}
                disabled={!canEdit}
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-[#374151] uppercase tracking-[0.03em] mb-1">
                {t('docs.linkTxLabel')}
              </label>
              <select
                value={editTxId}
                onChange={(e) => setEditTxId(e.target.value)}
                disabled={!canEdit}
                className="w-full input-base"
              >
                <option value="">{t('docs.linkTxNone')}</option>
                {transactions.map((tx) => (
                  <option key={tx.id} value={tx.id}>
                    {tx.txDate} &bull; {tx.description} ({formatCurrency(tx.totalPrice, activeGroup.currency || 'IDR', lang)})
                  </option>
                ))}
              </select>
            </div>

            <div className="pt-2.5 border-t border-[#DFE3E8] flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <a
                  href={`/uploads/${selectedDoc.filePath}?download=1`}
                  className="h-7 px-2.5 text-xs font-medium rounded-[3px] border border-[#C4CBD4] bg-white hover:bg-[#ECEEF2] text-[#111827] inline-flex items-center gap-1.5"
                >
                  <i className="fa-solid fa-download text-[11px]" />
                  <span>{t('docs.downloadBtn')}</span>
                </a>
                {!selectedDoc.transactionId && canEdit && (
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      const doc = selectedDoc;
                      setSelectedDoc(null);
                      setCreateTxDoc(doc);
                    }}
                    icon="fa-solid fa-plus"
                  >
                    {t('docs.createTxFromDoc')}
                  </Button>
                )}
              </div>

              <div className="flex items-center gap-2">
                <Button type="button" variant="secondary" size="sm" onClick={() => setSelectedDoc(null)}>
                  {t('common.close')}
                </Button>
                {canEdit && (
                  <Button type="submit" variant="primary" size="sm" isLoading={isSavingEdit}>
                    {t('docs.renameSave')}
                  </Button>
                )}
              </div>
            </div>
          </form>
        )}
      </Modal>

      {/* Create Transaction from Unlinked Document */}
      <TransactionModal
        isOpen={!!createTxDoc}
        onClose={() => setCreateTxDoc(null)}
        onSubmit={handleCreateTxSubmit}
        categories={catData?.categories || []}
        programs={progData?.programs || []}
        fundingSources={fundData?.fundingSources || []}
        accounts={accountsData?.accounts || []}
        units={unitData?.units || ['Unit', 'Paket', 'Pcs']}
        currency={activeGroup.currency || 'IDR'}
        onCreateCategory={
          user?.systemRole === 'SUPER_ADMIN' || activeGroup.userRole === 'GROUP_MANAGER'
            ? async (name: string, txType?: 'EXPENSE' | 'INCOME') => {
                const res = await api.post<{ success: boolean; category: GroupCategory }>(
                  `/api/groups/${activeGroup.id}/categories`,
                  { name, type: txType || 'EXPENSE', budgetAllocation: 0 }
                );
                queryClient.invalidateQueries({ queryKey: ['group-categories', activeGroup.id] });
                queryClient.invalidateQueries({ queryKey: ['analytics', activeGroup.id] });
                return res.category || null;
              }
            : undefined
        }
        initialValues={
          createTxDoc
            ? {
                description: createTxDoc.title,
                receiptPath: createTxDoc.filePath,
              }
            : undefined
        }
      />
    </div>
  );
};
