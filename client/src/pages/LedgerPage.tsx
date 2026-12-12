import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../api/client.js';
import { useAppStore } from '../store/useAppStore.js';
import type {
  Transaction,
  GroupCategory,
  GroupProgram,
  FundingSource,
  CashAccount,
  ClosedPeriodItem,
} from '../types/index.js';
import { TransactionTable } from '../components/ledger/TransactionTable.js';
import { TransactionModal } from '../components/ledger/TransactionModal.js';
import { DuplicateResolutionModal } from '../components/ledger/DuplicateResolutionModal.js';
import { ApprovalRejectModal } from '../components/ledger/ApprovalRejectModal.js';
import { ExcelImportModal } from '../components/ledger/ExcelImportModal.js';
import { ReceiptModal } from '../components/ledger/ReceiptModal.js';
import { SmartImportModal } from '../components/ledger/SmartImportModal.js';
import { Button } from '../components/ui/Button.js';
import { useTranslation } from '../i18n/index.js';

export const LedgerPage: React.FC = () => {
  const queryClient = useQueryClient();
  const { activeGroup, user, setActiveTab } = useAppStore();
  const { t } = useTranslation();

  // Modals state
  const [isAddEditOpen, setIsAddEditOpen] = useState(false);
  const [selectedTx, setSelectedTx] = useState<Transaction | null>(null);

  const [isVerifyOpen, setIsVerifyOpen] = useState(false);
  const [verifyTx, setVerifyTx] = useState<Transaction | null>(null);

  const [isRejectOpen, setIsRejectOpen] = useState(false);
  const [rejectTx, setRejectTx] = useState<Transaction | null>(null);

  const [isImportOpen, setIsImportOpen] = useState(false);
  const [isSmartImportOpen, setIsSmartImportOpen] = useState(false);
  const [isReceiptOpen, setIsReceiptOpen] = useState(false);
  const [receiptTx, setReceiptTx] = useState<Transaction | null>(null);

  // Fetch group transactions
  const { data: txData, isLoading: isLoadingTx, refetch } = useQuery<{ success: boolean; transactions: Transaction[] }>({
    queryKey: ['transactions', activeGroup?.id],
    queryFn: () => (activeGroup ? api.get(`/api/groups/${activeGroup.id}/transactions`) : Promise.resolve({ success: true, transactions: [] })),
    enabled: !!activeGroup,
  });
  const transactions = txData?.transactions || [];

  // Fetch categories
  const { data: catData } = useQuery<{ success: boolean; categories: GroupCategory[] }>({
    queryKey: ['group-categories', activeGroup?.id],
    queryFn: () => (activeGroup ? api.get(`/api/groups/${activeGroup.id}/categories`) : Promise.resolve({ success: true, categories: [] })),
    enabled: !!activeGroup,
  });
  const categories = catData?.categories || [];

  // Fetch programs
  const { data: progData } = useQuery<{ success: boolean; programs: GroupProgram[] }>({
    queryKey: ['group-programs', activeGroup?.id],
    queryFn: () => (activeGroup ? api.get(`/api/groups/${activeGroup.id}/programs`) : Promise.resolve({ success: true, programs: [] })),
    enabled: !!activeGroup,
  });
  const programs = progData?.programs || [];

  // Fetch funding sources
  const { data: fundData } = useQuery<{ success: boolean; fundingSources: FundingSource[] }>({
    queryKey: ['group-funding-sources', activeGroup?.id],
    queryFn: () => (activeGroup ? api.get(`/api/groups/${activeGroup.id}/funding-sources`) : Promise.resolve({ success: true, fundingSources: [] })),
    enabled: !!activeGroup,
  });
  const fundingSources = fundData?.fundingSources || [];

  // Fetch units
  const { data: unitData } = useQuery<{ success: boolean; units: string[] }>({
    queryKey: ['group-units', activeGroup?.id],
    queryFn: () => (activeGroup ? api.get(`/api/groups/${activeGroup.id}/units`) : Promise.resolve({ success: true, units: [] })),
    enabled: !!activeGroup,
  });
  const units = unitData?.units || ['Unit', 'Paket', 'Pcs', 'Lusin', 'Liter', 'Kg'];

  // Fetch cash accounts
  const { data: accountsData } = useQuery<{ success: boolean; accounts: CashAccount[] }>({
    queryKey: ['accounts', activeGroup?.id],
    queryFn: () => (activeGroup ? api.get(`/api/groups/${activeGroup.id}/accounts`) : Promise.resolve({ success: true, accounts: [] })),
    enabled: !!activeGroup,
  });
  const accounts = accountsData?.accounts || [];

  // Fetch closed periods
  const { data: periodsData } = useQuery<{ success: boolean; closedPeriods: ClosedPeriodItem[] }>({
    queryKey: ['periods', activeGroup?.id],
    queryFn: () => (activeGroup ? api.get(`/api/groups/${activeGroup.id}/periods`) : Promise.resolve({ success: true, closedPeriods: [] })),
    enabled: !!activeGroup,
  });
  const closedPeriodsSet = React.useMemo(
    () => new Set((periodsData?.closedPeriods || []).map((p) => p.period)),
    [periodsData]
  );

  if (!activeGroup) {
    return (
      <div className="bg-[#F4F5F7] min-h-[calc(100vh-48px)] p-4 flex items-center justify-center">
        <div className="bg-white border border-[#DFE3E8] rounded-[4px] p-6 text-center max-w-sm w-full">
          <i className="fa-solid fa-table-list text-2xl text-[#9CA3AF] mb-3" />
          <h3 className="text-sm font-semibold text-[#111827]">{t('common.noGroupActiveTitle')}</h3>
          <p className="text-[13px] text-[#6B7280] mt-1 leading-relaxed">
            {t('common.noGroupLedgerDesc')}
          </p>
          {user?.systemRole === 'SUPER_ADMIN' && (
            <Button
              variant="primary"
              size="sm"
              className="mt-4"
              onClick={() => setActiveTab('admin')}
              icon="fa-solid fa-shield-halved"
            >
              {t('common.openAdmin')}
            </Button>
          )}
        </div>
      </div>
    );
  }

  const isMainGroup = activeGroup?.groupType === 'MAIN';
  const isSubGroup = activeGroup?.groupType === 'SUB' && Boolean(activeGroup?.parentId);

  const invalidateParentTreasury = () => {
    if (activeGroup?.parentId) {
      queryClient.invalidateQueries({ queryKey: ['analytics', activeGroup.parentId] });
      queryClient.invalidateQueries({ queryKey: ['accounts', activeGroup.parentId] });
      queryClient.invalidateQueries({ queryKey: ['reports', activeGroup.parentId] });
      queryClient.invalidateQueries({ queryKey: ['group-funding-sources', activeGroup.parentId] });
    }
  };

  // Handle Create or Update Transaction
  const handleSubmitTransaction = async (data: any) => {
    if (selectedTx) {
      await api.patch(`/api/groups/${activeGroup.id}/transactions/${selectedTx.id}`, data);
    } else {
      await api.post(`/api/groups/${activeGroup.id}/transactions`, data);
    }
    queryClient.invalidateQueries({ queryKey: ['transactions', activeGroup.id] });
    queryClient.invalidateQueries({ queryKey: ['analytics', activeGroup.id] });
    queryClient.invalidateQueries({ queryKey: ['accounts', activeGroup.id] });
    queryClient.invalidateQueries({ queryKey: ['group-programs', activeGroup.id] });
    queryClient.invalidateQueries({ queryKey: ['group-funding-sources', activeGroup.id] });
    queryClient.invalidateQueries({ queryKey: ['periods', activeGroup.id] });
    queryClient.invalidateQueries({ queryKey: ['reports', activeGroup.id] });
    invalidateParentTreasury();
  };

  // Handle Delete Transaction
  const handleDeleteTransaction = async (tx: Transaction) => {
    if (!confirm(t('ledger.confirmDelete', { desc: tx.description, date: tx.txDate }))) return;
    try {
      await api.delete(`/api/groups/${activeGroup.id}/transactions/${tx.id}`);
      queryClient.invalidateQueries({ queryKey: ['transactions', activeGroup.id] });
      queryClient.invalidateQueries({ queryKey: ['analytics', activeGroup.id] });
      queryClient.invalidateQueries({ queryKey: ['accounts', activeGroup.id] });
      queryClient.invalidateQueries({ queryKey: ['group-programs', activeGroup.id] });
      queryClient.invalidateQueries({ queryKey: ['group-funding-sources', activeGroup.id] });
      queryClient.invalidateQueries({ queryKey: ['periods', activeGroup.id] });
      queryClient.invalidateQueries({ queryKey: ['reports', activeGroup.id] });
      invalidateParentTreasury();
    } catch (err: any) {
      alert(err.message || 'Gagal menghapus transaksi');
    }
  };

  // Handle Confirm Duplicate Resolution ("Bukan Dobel")
  const handleConfirmDuplicate = async (note: string) => {
    if (!verifyTx) return;
    await api.post(`/api/groups/${activeGroup.id}/transactions/${verifyTx.id}/verify-duplicate`, { note });
    queryClient.invalidateQueries({ queryKey: ['transactions', activeGroup.id] });
    queryClient.invalidateQueries({ queryKey: ['analytics', activeGroup.id] });
    queryClient.invalidateQueries({ queryKey: ['audit-logs', activeGroup.id] });
  };

  // Handle Approve / Reject Transaction
  const handleApproveTransaction = async (tx: Transaction) => {
    try {
      await api.post(`/api/groups/${activeGroup.id}/transactions/${tx.id}/approve`, {});
      queryClient.invalidateQueries({ queryKey: ['transactions', activeGroup.id] });
      queryClient.invalidateQueries({ queryKey: ['analytics', activeGroup.id] });
      queryClient.invalidateQueries({ queryKey: ['accounts', activeGroup.id] });
      queryClient.invalidateQueries({ queryKey: ['group-programs', activeGroup.id] });
      queryClient.invalidateQueries({ queryKey: ['group-funding-sources', activeGroup.id] });
      queryClient.invalidateQueries({ queryKey: ['periods', activeGroup.id] });
      queryClient.invalidateQueries({ queryKey: ['reports', activeGroup.id] });
      queryClient.invalidateQueries({ queryKey: ['audit-logs', activeGroup.id] });
    } catch (err: any) {
      alert(err.message || 'Gagal menyetujui transaksi');
    }
  };

  const handleRejectTransaction = async (note: string) => {
    if (!rejectTx) return;
    await api.post(`/api/groups/${activeGroup.id}/transactions/${rejectTx.id}/reject`, { note });
    queryClient.invalidateQueries({ queryKey: ['transactions', activeGroup.id] });
    queryClient.invalidateQueries({ queryKey: ['analytics', activeGroup.id] });
    queryClient.invalidateQueries({ queryKey: ['accounts', activeGroup.id] });
    queryClient.invalidateQueries({ queryKey: ['group-programs', activeGroup.id] });
    queryClient.invalidateQueries({ queryKey: ['group-funding-sources', activeGroup.id] });
    queryClient.invalidateQueries({ queryKey: ['periods', activeGroup.id] });
    queryClient.invalidateQueries({ queryKey: ['reports', activeGroup.id] });
    queryClient.invalidateQueries({ queryKey: ['audit-logs', activeGroup.id] });
  };

  // Handle Direct Export Excel
  const handleExportExcel = () => {
    window.location.href = `/api/groups/${activeGroup.id}/export`;
  };

  return (
    <div>
      {isLoadingTx ? (
        <div className="bg-[#F4F5F7] min-h-[calc(100vh-44px)] p-4 flex flex-col items-center justify-center text-[#6B7280]">
          <i className="fa-solid fa-circle-notch fa-spin text-xl mb-2 text-[#1F2937]" />
          <p className="text-xs font-medium">{t('ledger.loading')}</p>
        </div>
      ) : (
        <TransactionTable
          transactions={transactions}
          categories={categories}
          programs={programs}
          fundingSources={fundingSources}
          accounts={accounts}
          currency={activeGroup.currency || 'IDR'}
          closedPeriodsSet={closedPeriodsSet}
          userRole={activeGroup.userRole || 'VIEWER'}
          isSuperAdmin={user?.systemRole === 'SUPER_ADMIN'}
          onAddTransaction={() => {
            setSelectedTx(null);
            setIsAddEditOpen(true);
          }}
          onEditTransaction={(tx) => {
            setSelectedTx(tx);
            setIsAddEditOpen(true);
          }}
          onDeleteTransaction={handleDeleteTransaction}
          onVerifyDuplicate={(tx) => {
            setVerifyTx(tx);
            setIsVerifyOpen(true);
          }}
          onApproveTransaction={handleApproveTransaction}
          onRejectTransaction={(tx) => {
            setRejectTx(tx);
            setIsRejectOpen(true);
          }}
          onManageReceipt={(tx) => {
            setReceiptTx(tx);
            setIsReceiptOpen(true);
          }}
          onExportExcel={handleExportExcel}
          onImportExcel={() => setIsImportOpen(true)}
          onSmartImport={isMainGroup ? undefined : () => setIsSmartImportOpen(true)}
          onRefresh={() => refetch()}
          groupType={activeGroup.groupType}
          isSubGroup={isSubGroup}
        />
      )}

      {/* Transaction Add / Edit Modal */}
      <TransactionModal
        isOpen={isAddEditOpen}
        onClose={() => setIsAddEditOpen(false)}
        onSubmit={handleSubmitTransaction}
        transaction={selectedTx}
        categories={categories}
        programs={programs}
        fundingSources={fundingSources}
        accounts={accounts}
        units={units}
        currency={activeGroup.currency || 'IDR'}
        groupType={activeGroup.groupType}
        isSubGroup={isSubGroup}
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
        onCreateProgram={
          user?.systemRole === 'SUPER_ADMIN' || activeGroup.userRole === 'GROUP_MANAGER'
            ? async (name: string) => {
                const res = await api.post<{ success: boolean; program: GroupProgram }>(
                  `/api/groups/${activeGroup.id}/programs`,
                  { name, budgetAllocation: 0 }
                );
                queryClient.invalidateQueries({ queryKey: ['group-programs', activeGroup.id] });
                queryClient.invalidateQueries({ queryKey: ['analytics', activeGroup.id] });
                return res.program || null;
              }
            : undefined
        }
        onCreateFundingSource={
          !isSubGroup && (user?.systemRole === 'SUPER_ADMIN' || activeGroup.userRole === 'GROUP_MANAGER')
            ? async (name: string) => {
                const res = await api.post<{ success: boolean; fundingSource: FundingSource }>(
                  `/api/groups/${activeGroup.id}/funding-sources`,
                  { name, sourceType: 'DONOR' }
                );
                queryClient.invalidateQueries({ queryKey: ['group-funding-sources', activeGroup.id] });
                queryClient.invalidateQueries({ queryKey: ['analytics', activeGroup.id] });
                return res.fundingSource || null;
              }
            : undefined
        }
      />

      {/* Approval Reject Modal */}
      <ApprovalRejectModal
        isOpen={isRejectOpen}
        onClose={() => {
          setIsRejectOpen(false);
          setRejectTx(null);
        }}
        onConfirm={handleRejectTransaction}
        transaction={rejectTx}
        currency={activeGroup.currency || 'IDR'}
      />

      {/* Smart Invoice Import Modal */}
      <SmartImportModal
        isOpen={isSmartImportOpen}
        onClose={() => setIsSmartImportOpen(false)}
        groupId={activeGroup.id}
        categories={categories}
        programs={programs}
        fundingSources={fundingSources}
        accounts={accounts}
        units={units}
        currency={activeGroup.currency || 'IDR'}
        isSubGroup={isSubGroup}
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
        onSubmit={handleSubmitTransaction}
      />

      {/* Duplicate Resolution Modal */}
      <DuplicateResolutionModal
        isOpen={isVerifyOpen}
        onClose={() => {
          setIsVerifyOpen(false);
          setVerifyTx(null);
        }}
        onConfirm={handleConfirmDuplicate}
        transaction={verifyTx}
        currency={activeGroup.currency || 'IDR'}
      />

      {/* Excel Import Modal */}
      <ExcelImportModal
        isOpen={isImportOpen}
        onClose={() => setIsImportOpen(false)}
        groupId={activeGroup.id}
        currency={activeGroup.currency || 'IDR'}
        canManage={user?.systemRole === 'SUPER_ADMIN' || activeGroup.userRole === 'GROUP_MANAGER'}
        onImportSuccess={() => {
          queryClient.invalidateQueries({ queryKey: ['transactions', activeGroup.id] });
          queryClient.invalidateQueries({ queryKey: ['analytics', activeGroup.id] });
          queryClient.invalidateQueries({ queryKey: ['group-categories', activeGroup.id] });
          queryClient.invalidateQueries({ queryKey: ['group-programs', activeGroup.id] });
          queryClient.invalidateQueries({ queryKey: ['group-funding-sources', activeGroup.id] });
          queryClient.invalidateQueries({ queryKey: ['accounts', activeGroup.id] });
          queryClient.invalidateQueries({ queryKey: ['reports', activeGroup.id] });
          invalidateParentTreasury();
        }}
      />

      {/* Receipt Modal */}
      <ReceiptModal
        isOpen={isReceiptOpen}
        onClose={() => {
          setIsReceiptOpen(false);
          setReceiptTx(null);
        }}
        groupId={activeGroup.id}
        transaction={receiptTx}
        currency={activeGroup.currency || 'IDR'}
        onUploadSuccess={() => {
          queryClient.invalidateQueries({ queryKey: ['transactions', activeGroup.id] });
        }}
      />
    </div>
  );
};
