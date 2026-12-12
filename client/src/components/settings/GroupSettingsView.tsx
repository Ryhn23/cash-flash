import React, { useState, useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../api/client.js';
import { Button } from '../ui/Button.js';
import { Input } from '../ui/Input.js';
import { Modal } from '../ui/Modal.js';
import { TransactionModal } from '../ledger/TransactionModal.js';
import {
  SUPPORTED_CURRENCIES,
  formatCurrency,
  getCurrencyDecimals,
  getCurrencyPlaceholder,
  parseCurrencyInput,
  roundForCurrency,
} from '../../utils/format.js';
import { useTranslation } from '../../i18n/index.js';
import { SectionFade } from '../../utils/motion.js';
import { useAppStore } from '../../store/useAppStore.js';
import type {
  FinancialGroup,
  GroupMember,
  GroupCategory,
  GroupProgram,
  FundingSource,
  FundingSourceType,
  CashAccount,
  PeriodSummaryItem,
  User,
  CurrencyCode,
  BankItem,
} from '../../types/index.js';
import clsx from 'clsx';

export interface GroupSettingsViewProps {
  group: FinancialGroup;
  canManage: boolean;
}

type SettingsTab = 'general' | 'accounts' | 'programs' | 'funding-sources' | 'periods' | 'categories' | 'units' | 'members';

export const GroupSettingsView: React.FC<GroupSettingsViewProps> = ({ group, canManage }) => {
  const queryClient = useQueryClient();
  const { t, lang } = useTranslation();
  const { organizationName, setOrganizationName, loginAppearance, setLoginAppearance, user, activeGroup, setActiveGroup } = useAppStore();
  const [activeSubTab, setActiveSubTab] = useState<SettingsTab>('general');
  const canEditAppearance = user?.systemRole === 'SUPER_ADMIN';

  // Organization Name State
  const [orgInput, setOrgInput] = useState(organizationName);
  const [isSavingOrg, setIsSavingOrg] = useState(false);
  const [orgMsg, setOrgMsg] = useState<string | null>(null);
  const [orgError, setOrgError] = useState<string | null>(null);

  useEffect(() => {
    setOrgInput(organizationName);
  }, [organizationName]);

  // Login Appearance Settings State
  const [bgModeDraft, setBgModeDraft] = useState<'default' | 'custom' | 'none'>(loginAppearance.bgMode);
  const [bgBlurDraft, setBgBlurDraft] = useState<number>(loginAppearance.blur);
  const [bgOverlayDraft, setBgOverlayDraft] = useState<number>(loginAppearance.overlay);
  const [isSavingAppearance, setIsSavingAppearance] = useState(false);
  const [appearanceMsg, setAppearanceMsg] = useState<string | null>(null);
  const [appearanceError, setAppearanceError] = useState<string | null>(null);

  useEffect(() => {
    setBgModeDraft(loginAppearance.bgMode);
    setBgBlurDraft(loginAppearance.blur);
    setBgOverlayDraft(loginAppearance.overlay);
  }, [loginAppearance]);

  // Group Details Form State
  const [name, setName] = useState(group.name);
  const [description, setDescription] = useState(group.description || '');
  const [groupCurrency, setGroupCurrency] = useState<CurrencyCode>((group.currency as CurrencyCode) || 'IDR');
  const [budgetLimit, setBudgetLimit] = useState(group.budgetLimit);
  const [approvalEnabled, setApprovalEnabled] = useState<number>(group.approvalEnabled || 0);
  const [approvalThreshold, setApprovalThreshold] = useState<number>(group.approvalThreshold || 0);
  const [isSavingGroup, setIsSavingGroup] = useState(false);
  const [groupSaveMsg, setGroupSaveMsg] = useState<string | null>(null);

  useEffect(() => {
    setName(group.name);
    setDescription(group.description || '');
    setGroupCurrency((group.currency as CurrencyCode) || 'IDR');
    setBudgetLimit(group.budgetLimit);
    setApprovalEnabled(group.approvalEnabled || 0);
    setApprovalThreshold(group.approvalThreshold || 0);
  }, [group]);

  // Cash Account Form State
  const [newAccName, setNewAccName] = useState('');
  const [newAccType, setNewAccType] = useState<'CASH' | 'BANK' | 'EWALLET' | 'PETTY_CASH'>('BANK');
  const [newAccBank, setNewAccBank] = useState('');
  const [isAddingBank, setIsAddingBank] = useState(false);
  const [newBankDraft, setNewBankDraft] = useState('');
  const [isSavingBank, setIsSavingBank] = useState(false);
  const [newAccNumber, setNewAccNumber] = useState('');
  const [newAccCurrency, setNewAccCurrency] = useState<string>('');
  const [newAccBalance, setNewAccBalance] = useState(0);
  const [newAccBalanceText, setNewAccBalanceText] = useState('');
  const [newAccRate, setNewAccRate] = useState('');
  const [newAccDate, setNewAccDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [newAccRecordAsIncome, setNewAccRecordAsIncome] = useState(true);
  const [isAddingAcc, setIsAddingAcc] = useState(false);

  // Edit Cash Account Modal State
  const [editingAccount, setEditingAccount] = useState<CashAccount | null>(null);
  const [editAccName, setEditAccName] = useState('');
  const [editAccType, setEditAccType] = useState<'CASH' | 'BANK' | 'EWALLET' | 'PETTY_CASH'>('BANK');
  const [editAccBank, setEditAccBank] = useState('');
  const [isAddingEditBank, setIsAddingEditBank] = useState(false);
  const [editBankDraft, setEditBankDraft] = useState('');
  const [editAccNumber, setEditAccNumber] = useState('');
  const [editAccCurrency, setEditAccCurrency] = useState<string>('');
  const [isSavingEditAcc, setIsSavingEditAcc] = useState(false);

  // Quick Cash-In / Transfer modal from Accounts tab
  const [txModalInitial, setTxModalInitial] = useState<{
    type: 'EXPENSE' | 'INCOME' | 'TRANSFER';
    accountId?: string;
    currency?: CurrencyCode;
    entryMode?: 'ITEMIZED' | 'LUMP_SUM';
  } | null>(null);

  // Period Lock State
  const [closeMonth, setCloseMonth] = useState(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  });
  const [closeNote, setCloseNote] = useState('');
  const [isClosingPeriod, setIsClosingPeriod] = useState(false);

  // New & Edit Category State
  const [newCatName, setNewCatName] = useState('');
  const [newCatType, setNewCatType] = useState<'EXPENSE' | 'INCOME'>('EXPENSE');
  const [isAddingCat, setIsAddingCat] = useState(false);
  const [editingCatId, setEditingCatId] = useState<string | null>(null);
  const [editCatName, setEditCatName] = useState('');
  const [editCatType, setEditCatType] = useState<'EXPENSE' | 'INCOME'>('EXPENSE');
  const [isSavingCat, setIsSavingCat] = useState(false);

  // Program & Pagu State
  const [newProgName, setNewProgName] = useState('');
  const [newProgBudget, setNewProgBudget] = useState(0);
  const [newProgDesc, setNewProgDesc] = useState('');
  const [isAddingProg, setIsAddingProg] = useState(false);
  const [editingProgId, setEditingProgId] = useState<string | null>(null);
  const [editProgName, setEditProgName] = useState('');
  const [editProgBudget, setEditProgBudget] = useState(0);
  const [editProgDesc, setEditProgDesc] = useState('');
  const [isSavingProg, setIsSavingProg] = useState(false);

  // Funding Sources State
  const [newFundName, setNewFundName] = useState('');
  const [newFundType, setNewFundType] = useState<FundingSourceType>('DONOR');
  const [newFundDesc, setNewFundDesc] = useState('');
  const [isAddingFund, setIsAddingFund] = useState(false);
  const [editingFundId, setEditingFundId] = useState<string | null>(null);
  const [editFundName, setEditFundName] = useState('');
  const [editFundType, setEditFundType] = useState<FundingSourceType>('DONOR');
  const [editFundDesc, setEditFundDesc] = useState('');
  const [isSavingFund, setIsSavingFund] = useState(false);

  // New Unit State
  const [newUnitName, setNewUnitName] = useState('');

  // Add Member Modal State
  const [isAddMemberOpen, setIsAddMemberOpen] = useState(false);
  const [selectedUserId, setSelectedUserId] = useState('');
  const [selectedGroupRole, setSelectedGroupRole] = useState<'GROUP_MANAGER' | 'EDITOR' | 'VIEWER'>('EDITOR');
  const [memberError, setMemberError] = useState<string | null>(null);

  // Fetch group categories
  const { data: catData } = useQuery<{ success: boolean; categories: GroupCategory[] }>({
    queryKey: ['group-categories', group.id],
    queryFn: () => api.get(`/api/groups/${group.id}/categories`),
  });
  const categories = catData?.categories || [];

  // Fetch group programs
  const { data: progData } = useQuery<{ success: boolean; programs: GroupProgram[]; totalAllocatedBudget: number }>({
    queryKey: ['group-programs', group.id],
    queryFn: () => api.get(`/api/groups/${group.id}/programs`),
  });
  const programs = progData?.programs || [];

  // Fetch funding sources
  const { data: fundData } = useQuery<{ success: boolean; fundingSources: FundingSource[] }>({
    queryKey: ['group-funding-sources', group.id],
    queryFn: () => api.get(`/api/groups/${group.id}/funding-sources`),
  });
  const fundingSources = fundData?.fundingSources || [];

  // Fetch group units
  const { data: unitData } = useQuery<{ success: boolean; units: string[] }>({
    queryKey: ['group-units', group.id],
    queryFn: () => api.get(`/api/groups/${group.id}/units`),
  });
  const units = unitData?.units || [];

  // Fetch group members
  const { data: memberData } = useQuery<{ success: boolean; members: GroupMember[] }>({
    queryKey: ['group-members', group.id],
    queryFn: () => api.get(`/api/groups/${group.id}/members`),
  });
  const members = memberData?.members || [];

  // Fetch cash accounts
  const { data: accountsData } = useQuery<{ success: boolean; accounts: CashAccount[] }>({
    queryKey: ['accounts', group.id],
    queryFn: () => api.get(`/api/groups/${group.id}/accounts`),
  });
  const accounts = accountsData?.accounts || [];

  // Fetch reusable banks
  const { data: banksData } = useQuery<{ success: boolean; banks: BankItem[] }>({
    queryKey: ['banks'],
    queryFn: () => api.get('/api/banks'),
  });
  const savedBanks = banksData?.banks || [];

  // Fetch period summaries
  const { data: periodsData } = useQuery<{ success: boolean; summary: PeriodSummaryItem[] }>({
    queryKey: ['periods', group.id],
    queryFn: () => api.get(`/api/groups/${group.id}/periods`),
  });
  const periodSummaries = periodsData?.summary || [];

  // Fetch all users for adding member
  const { data: allUsersData } = useQuery<{ success: boolean; users: User[] }>({
    queryKey: ['users'],
    queryFn: () => api.get('/api/users'),
    enabled: isAddMemberOpen,
  });
  const allUsers = allUsersData?.users || [];
  const nonMembers = allUsers.filter((u) => !members.some((m) => m.userId === u.id));

  const totalProgramAllocation = programs.reduce((sum, p) => sum + (p.budgetAllocation || 0), 0);
  const managerCount = members.filter((m) => m.groupRole === 'GROUP_MANAGER').length;
  const editorCount = members.filter((m) => m.groupRole === 'EDITOR').length;
  const viewerCount = members.filter((m) => m.groupRole === 'VIEWER').length;

  const activeCurrency = group.currency || 'IDR';

  // Save Group Settings
  const handleSaveGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingGroup(true);
    setGroupSaveMsg(null);
    try {
      await api.patch(`/api/groups/${group.id}`, {
        name: name.trim(),
        description: description.trim(),
        currency: groupCurrency,
        budgetLimit,
        approvalEnabled,
        approvalThreshold,
      });
      if (activeGroup?.id === group.id) {
        setActiveGroup({
          ...activeGroup,
          name: name.trim(),
          description: description.trim(),
          currency: groupCurrency,
          budgetLimit,
          approvalEnabled,
          approvalThreshold,
        });
      }
      queryClient.invalidateQueries({ queryKey: ['groups'] });
      queryClient.invalidateQueries({ queryKey: ['analytics', group.id] });
      queryClient.invalidateQueries({ queryKey: ['transactions', group.id] });
      queryClient.invalidateQueries({ queryKey: ['reports', group.id] });
      queryClient.invalidateQueries({ queryKey: ['accounts', group.id] });
      setGroupSaveMsg(t('settings.savedSuccess'));
      setTimeout(() => setGroupSaveMsg(null), 3000);
    } catch (err: any) {
      alert(err.message || 'Gagal menyimpan pengaturan');
    } finally {
      setIsSavingGroup(false);
    }
  };

  // Add Category
  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCatName.trim()) return;
    setIsAddingCat(true);
    try {
      await api.post(`/api/groups/${group.id}/categories`, {
        name: newCatName.trim(),
        type: newCatType,
        budgetAllocation: 0,
      });
      setNewCatName('');
      setNewCatType('EXPENSE');
      queryClient.invalidateQueries({ queryKey: ['group-categories', group.id] });
      queryClient.invalidateQueries({ queryKey: ['analytics', group.id] });
    } catch (err: any) {
      alert(err.message || 'Gagal menambahkan kategori');
    } finally {
      setIsAddingCat(false);
    }
  };

  // Update Category
  const handleUpdateCategory = async (catId: string) => {
    if (!editCatName.trim()) return;
    setIsSavingCat(true);
    try {
      await api.patch(`/api/groups/${group.id}/categories/${catId}`, {
        name: editCatName.trim(),
        type: editCatType,
      });
      setEditingCatId(null);
      queryClient.invalidateQueries({ queryKey: ['group-categories', group.id] });
      queryClient.invalidateQueries({ queryKey: ['analytics', group.id] });
      queryClient.invalidateQueries({ queryKey: ['transactions', group.id] });
      queryClient.invalidateQueries({ queryKey: ['reports', group.id] });
    } catch (err: any) {
      alert(err.message || 'Gagal memperbarui kategori');
    } finally {
      setIsSavingCat(false);
    }
  };

  // Add Program
  const handleAddProgram = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newProgName.trim()) return;
    setIsAddingProg(true);
    try {
      await api.post(`/api/groups/${group.id}/programs`, {
        name: newProgName.trim(),
        description: newProgDesc.trim() || null,
        budgetAllocation: newProgBudget,
      });
      setNewProgName('');
      setNewProgBudget(0);
      setNewProgDesc('');
      queryClient.invalidateQueries({ queryKey: ['group-programs', group.id] });
      queryClient.invalidateQueries({ queryKey: ['analytics', group.id] });
      queryClient.invalidateQueries({ queryKey: ['reports', group.id] });
    } catch (err: any) {
      alert(err.message || 'Gagal menambahkan program');
    } finally {
      setIsAddingProg(false);
    }
  };

  // Update Program
  const handleUpdateProgram = async (programId: string) => {
    if (!editProgName.trim()) return;
    setIsSavingProg(true);
    try {
      await api.patch(`/api/groups/${group.id}/programs/${programId}`, {
        name: editProgName.trim(),
        description: editProgDesc.trim() || null,
        budgetAllocation: editProgBudget,
      });
      setEditingProgId(null);
      queryClient.invalidateQueries({ queryKey: ['group-programs', group.id] });
      queryClient.invalidateQueries({ queryKey: ['analytics', group.id] });
      queryClient.invalidateQueries({ queryKey: ['transactions', group.id] });
      queryClient.invalidateQueries({ queryKey: ['reports', group.id] });
    } catch (err: any) {
      alert(err.message || 'Gagal memperbarui program');
    } finally {
      setIsSavingProg(false);
    }
  };

  // Delete Program
  const handleDeleteProgram = async (prog: GroupProgram) => {
    if (!window.confirm(t('programs.deleteConfirm', { name: prog.name }))) return;
    try {
      await api.delete(`/api/groups/${group.id}/programs/${prog.id}`);
      if (editingProgId === prog.id) setEditingProgId(null);
      queryClient.invalidateQueries({ queryKey: ['group-programs', group.id] });
      queryClient.invalidateQueries({ queryKey: ['analytics', group.id] });
      queryClient.invalidateQueries({ queryKey: ['transactions', group.id] });
      queryClient.invalidateQueries({ queryKey: ['reports', group.id] });
    } catch (err: any) {
      alert(err.message || 'Gagal menghapus program');
    }
  };

  // Add Funding Source
  const handleAddFundingSource = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFundName.trim()) return;
    setIsAddingFund(true);
    try {
      await api.post(`/api/groups/${group.id}/funding-sources`, {
        name: newFundName.trim(),
        sourceType: newFundType,
        description: newFundDesc.trim() || null,
      });
      setNewFundName('');
      setNewFundType('DONOR');
      setNewFundDesc('');
      queryClient.invalidateQueries({ queryKey: ['group-funding-sources', group.id] });
      queryClient.invalidateQueries({ queryKey: ['analytics', group.id] });
      queryClient.invalidateQueries({ queryKey: ['reports', group.id] });
    } catch (err: any) {
      alert(err.message || 'Gagal menambahkan sumber dana');
    } finally {
      setIsAddingFund(false);
    }
  };

  // Update Funding Source
  const handleUpdateFundingSource = async (sourceId: string) => {
    if (!editFundName.trim()) return;
    setIsSavingFund(true);
    try {
      await api.patch(`/api/groups/${group.id}/funding-sources/${sourceId}`, {
        name: editFundName.trim(),
        sourceType: editFundType,
        description: editFundDesc.trim() || null,
      });
      setEditingFundId(null);
      queryClient.invalidateQueries({ queryKey: ['group-funding-sources', group.id] });
      queryClient.invalidateQueries({ queryKey: ['analytics', group.id] });
      queryClient.invalidateQueries({ queryKey: ['transactions', group.id] });
      queryClient.invalidateQueries({ queryKey: ['reports', group.id] });
    } catch (err: any) {
      alert(err.message || 'Gagal memperbarui sumber dana');
    } finally {
      setIsSavingFund(false);
    }
  };

  // Delete Funding Source
  const handleDeleteFundingSource = async (src: FundingSource) => {
    if (!window.confirm(t('funding.deleteConfirm', { name: src.name }))) return;
    try {
      await api.delete(`/api/groups/${group.id}/funding-sources/${src.id}`);
      if (editingFundId === src.id) setEditingFundId(null);
      queryClient.invalidateQueries({ queryKey: ['group-funding-sources', group.id] });
      queryClient.invalidateQueries({ queryKey: ['analytics', group.id] });
      queryClient.invalidateQueries({ queryKey: ['transactions', group.id] });
      queryClient.invalidateQueries({ queryKey: ['reports', group.id] });
    } catch (err: any) {
      alert(err.message || 'Gagal menghapus sumber dana');
    }
  };

  // Delete Category
  const handleDeleteCategory = async (cat: GroupCategory) => {
    if (!window.confirm(t('settings.catDeleteConfirm', { name: cat.name }))) return;
    try {
      await api.delete(`/api/groups/${group.id}/categories/${cat.id}`);
      if (editingCatId === cat.id) setEditingCatId(null);
      queryClient.invalidateQueries({ queryKey: ['group-categories', group.id] });
      queryClient.invalidateQueries({ queryKey: ['analytics', group.id] });
      queryClient.invalidateQueries({ queryKey: ['transactions', group.id] });
      queryClient.invalidateQueries({ queryKey: ['reports', group.id] });
    } catch (err: any) {
      alert(err.message || 'Gagal menghapus kategori');
    }
  };

  // Organization Name Handler
  const handleSaveOrg = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingOrg(true);
    setOrgMsg(null);
    setOrgError(null);
    try {
      const res = await api.patch<{
        success: boolean;
        brandName: string;
        organizationName: string;
      }>('/api/settings/organization', {
        organizationName: orgInput,
      });
      setOrganizationName(res.organizationName);
      setOrgInput(res.organizationName);
      setOrgMsg(t('settings.orgNameSaved'));
      setTimeout(() => setOrgMsg(null), 3000);
    } catch (err: any) {
      setOrgError(err.message || 'Gagal memperbarui nama organisasi');
    } finally {
      setIsSavingOrg(false);
    }
  };

  // Login Appearance Handlers
  const handleSaveAppearance = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingAppearance(true);
    setAppearanceMsg(null);
    setAppearanceError(null);
    try {
      const res = await api.patch<{
        success: boolean;
        bgMode: 'default' | 'custom' | 'none';
        bgUrl: string | null;
        blur: number;
        overlay: number;
      }>('/api/settings/login-appearance', {
        bgMode: bgModeDraft,
        blur: bgBlurDraft,
        overlay: bgOverlayDraft,
      });
      setLoginAppearance({
        bgMode: res.bgMode,
        bgUrl: res.bgUrl,
        blur: res.blur,
        overlay: res.overlay,
      });
      setAppearanceMsg(t('settings.loginBgSaved'));
      setTimeout(() => setAppearanceMsg(null), 3000);
    } catch (err: any) {
      setAppearanceError(err.message || 'Gagal memperbarui tampilan halaman masuk');
    } finally {
      setIsSavingAppearance(false);
    }
  };

  const handleUploadLoginBg = async (file?: File) => {
    if (!file) return;
    setIsSavingAppearance(true);
    setAppearanceMsg(null);
    setAppearanceError(null);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const res = await api.post<{
        success: boolean;
        bgMode: 'default' | 'custom' | 'none';
        bgUrl: string | null;
        blur: number;
        overlay: number;
      }>('/api/settings/login-bg', formData);
      setLoginAppearance({
        bgMode: res.bgMode,
        bgUrl: res.bgUrl,
        blur: res.blur,
        overlay: res.overlay,
      });
      setAppearanceMsg(t('settings.loginBgSaved'));
      setTimeout(() => setAppearanceMsg(null), 3000);
    } catch (err: any) {
      setAppearanceError(err.message || 'Gagal mengunggah gambar latar');
    } finally {
      setIsSavingAppearance(false);
    }
  };

  const handleResetLoginBg = async () => {
    setIsSavingAppearance(true);
    setAppearanceMsg(null);
    setAppearanceError(null);
    try {
      const res = await api.delete<{
        success: boolean;
        bgMode: 'default' | 'custom' | 'none';
        bgUrl: string | null;
        blur: number;
        overlay: number;
      }>('/api/settings/login-bg');
      setLoginAppearance({
        bgMode: res.bgMode,
        bgUrl: res.bgUrl,
        blur: res.blur,
        overlay: res.overlay,
      });
      setAppearanceMsg(t('settings.loginBgSaved'));
      setTimeout(() => setAppearanceMsg(null), 3000);
    } catch (err: any) {
      setAppearanceError(err.message || 'Gagal mereset tampilan halaman masuk');
    } finally {
      setIsSavingAppearance(false);
    }
  };

  // Add Custom Unit
  const handleAddUnit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newUnitName.trim()) return;
    try {
      await api.post(`/api/groups/${group.id}/units`, { name: newUnitName.trim() });
      setNewUnitName('');
      queryClient.invalidateQueries({ queryKey: ['group-units', group.id] });
    } catch (err: any) {
      alert(err.message || 'Gagal menambahkan satuan');
    }
  };

  // Add Member
  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedUserId) {
      setMemberError('Silakan pilih pengguna');
      return;
    }
    setMemberError(null);
    try {
      await api.post(`/api/groups/${group.id}/members`, {
        userId: selectedUserId,
        groupRole: selectedGroupRole,
      });
      setIsAddMemberOpen(false);
      setSelectedUserId('');
      queryClient.invalidateQueries({ queryKey: ['group-members', group.id] });
    } catch (err: any) {
      setMemberError(err.message || 'Gagal menambahkan anggota');
    }
  };

  // Update Member Role
  const handleUpdateRole = async (userId: string, newRole: 'GROUP_MANAGER' | 'EDITOR' | 'VIEWER') => {
    try {
      await api.patch(`/api/groups/${group.id}/members/${userId}`, { groupRole: newRole });
      queryClient.invalidateQueries({ queryKey: ['group-members', group.id] });
    } catch (err: any) {
      alert(err.message || 'Gagal mengubah peran anggota');
    }
  };

  // Remove Member
  const handleRemoveMember = async (userId: string, memberName: string) => {
    if (!confirm(`Apakah Anda yakin ingin mengeluarkan ${memberName} dari grup ini?`)) return;
    try {
      await api.delete(`/api/groups/${group.id}/members/${userId}`);
      queryClient.invalidateQueries({ queryKey: ['group-members', group.id] });
    } catch (err: any) {
      alert(err.message || 'Gagal mengeluarkan anggota');
    }
  };

  const canEditCashflow =
    canManage || group.userRole === 'EDITOR' || user?.systemRole === 'SUPER_ADMIN';

  const handleAddAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newAccName.trim()) return;
    const accInputCurrency = (newAccCurrency || activeCurrency) as CurrencyCode;
    const isForeignOpening = accInputCurrency !== activeCurrency && newAccBalance > 0;
    const parsedAccRate = parseFloat(newAccRate);
    if (isForeignOpening && (!Number.isFinite(parsedAccRate) || parsedAccRate <= 0)) {
      alert(t('currency.errRatePositive'));
      return;
    }

    setIsAddingAcc(true);
    try {
      await api.post(`/api/groups/${group.id}/accounts`, {
        name: newAccName.trim(),
        accountType: newAccType,
        bankName: newAccBank.trim() || null,
        accountNumber: newAccNumber.trim() || null,
        currency: newAccCurrency ? (newAccCurrency as CurrencyCode) : null,
        initialBalance: newAccBalance,
        ...(isForeignOpening ? { exchangeRate: parsedAccRate } : {}),
        ...(newAccBalance > 0
          ? { openingDate: newAccDate, recordAsIncome: newAccRecordAsIncome }
          : {}),
      });
      setNewAccName('');
      setNewAccBank('');
      setNewAccNumber('');
      setNewAccCurrency('');
      setNewAccBalance(0);
      setNewAccBalanceText('');
      setNewAccRate('');
      queryClient.invalidateQueries({ queryKey: ['accounts', group.id] });
      queryClient.invalidateQueries({ queryKey: ['banks'] });
      queryClient.invalidateQueries({ queryKey: ['transactions', group.id] });
      queryClient.invalidateQueries({ queryKey: ['analytics', group.id] });
      queryClient.invalidateQueries({ queryKey: ['reports', group.id] });
    } catch (err: any) {
      alert(err.message || 'Gagal menambah rekening');
    } finally {
      setIsAddingAcc(false);
    }
  };

  const handleQuickCreateBank = async (draftName: string, target: 'ADD' | 'EDIT') => {
    const clean = draftName.trim();
    if (clean.length < 2) return;
    setIsSavingBank(true);
    try {
      const res = await api.post<{ success: boolean; bank: BankItem }>('/api/banks', { name: clean });
      queryClient.invalidateQueries({ queryKey: ['banks'] });
      if (target === 'ADD') {
        setNewAccBank(res.bank.name);
        setIsAddingBank(false);
        setNewBankDraft('');
      } else {
        setEditAccBank(res.bank.name);
        setIsAddingEditBank(false);
        setEditBankDraft('');
      }
    } catch (err: any) {
      alert(err.message || 'Gagal menyimpan nama bank');
    } finally {
      setIsSavingBank(false);
    }
  };

  const handleDeleteBank = async (bank: BankItem) => {
    try {
      await api.delete(`/api/banks/${bank.id}`);
      queryClient.invalidateQueries({ queryKey: ['banks'] });
    } catch (err: any) {
      alert(err.message || 'Gagal menghapus bank');
    }
  };

  const handleOpenEditAccount = (acc: CashAccount) => {
    setEditingAccount(acc);
    setEditAccName(acc.name);
    setEditAccType(acc.accountType);
    setEditAccBank(acc.bankName || '');
    setIsAddingEditBank(false);
    setEditBankDraft('');
    setEditAccNumber(acc.accountNumber || '');
    setEditAccCurrency(acc.currency || '');
  };

  const handleSaveEditAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingAccount || !editAccName.trim()) return;
    setIsSavingEditAcc(true);
    try {
      await api.patch(`/api/groups/${group.id}/accounts/${editingAccount.id}`, {
        name: editAccName.trim(),
        accountType: editAccType,
        bankName: editAccBank.trim() || null,
        accountNumber: editAccNumber.trim() || null,
        currency: editAccCurrency ? (editAccCurrency as CurrencyCode) : null,
      });
      setEditingAccount(null);
      queryClient.invalidateQueries({ queryKey: ['accounts', group.id] });
      queryClient.invalidateQueries({ queryKey: ['banks'] });
      queryClient.invalidateQueries({ queryKey: ['transactions', group.id] });
      queryClient.invalidateQueries({ queryKey: ['analytics', group.id] });
      queryClient.invalidateQueries({ queryKey: ['reports', group.id] });
    } catch (err: any) {
      alert(err.message || 'Gagal memperbarui rekening');
    } finally {
      setIsSavingEditAcc(false);
    }
  };

  const handleQuickAccountTxSubmit = async (data: any) => {
    await api.post(`/api/groups/${group.id}/transactions`, data);
    queryClient.invalidateQueries({ queryKey: ['accounts', group.id] });
    queryClient.invalidateQueries({ queryKey: ['transactions', group.id] });
    queryClient.invalidateQueries({ queryKey: ['analytics', group.id] });
    queryClient.invalidateQueries({ queryKey: ['periods', group.id] });
    queryClient.invalidateQueries({ queryKey: ['reports', group.id] });
  };

  const handleSetDefaultAccount = async (accountId: string) => {
    try {
      await api.patch(`/api/groups/${group.id}/accounts/${accountId}`, { isDefault: 1 });
      queryClient.invalidateQueries({ queryKey: ['accounts', group.id] });
    } catch (err: any) {
      alert(err.message || 'Gagal mengubah rekening utama');
    }
  };

  const handleDeleteAccount = async (acc: CashAccount) => {
    if (!confirm(t('accounts.confirmDelete', { name: acc.name }))) return;
    try {
      await api.delete(`/api/groups/${group.id}/accounts/${acc.id}`);
      queryClient.invalidateQueries({ queryKey: ['accounts', group.id] });
      queryClient.invalidateQueries({ queryKey: ['analytics', group.id] });
    } catch (err: any) {
      alert(err.message || 'Gagal menghapus rekening');
    }
  };

  const handleClosePeriod = async (periodToClose: string, noteText?: string) => {
    setIsClosingPeriod(true);
    try {
      await api.post(`/api/groups/${group.id}/periods/close`, {
        period: periodToClose,
        note: noteText?.trim() || undefined,
      });
      setCloseNote('');
      queryClient.invalidateQueries({ queryKey: ['periods', group.id] });
      queryClient.invalidateQueries({ queryKey: ['reports', group.id] });
    } catch (err: any) {
      alert(err.message || 'Gagal menutup periode');
    } finally {
      setIsClosingPeriod(false);
    }
  };

  const handleReopenPeriod = async (periodToOpen: string) => {
    if (!confirm(t('periods.confirmReopen', { period: periodToOpen }))) return;
    try {
      await api.delete(`/api/groups/${group.id}/periods/${periodToOpen}`);
      queryClient.invalidateQueries({ queryKey: ['periods', group.id] });
      queryClient.invalidateQueries({ queryKey: ['reports', group.id] });
    } catch (err: any) {
      alert(err.message || 'Gagal membuka kembali periode');
    }
  };

  const tabs: Array<{ id: SettingsTab; label: string }> = [
    { id: 'general', label: t('settings.tabGeneral') },
    { id: 'accounts', label: `${t('accounts.title')} (${accounts.length})` },
    { id: 'programs', label: t('programs.tabTitle', { count: programs.length }) },
    { id: 'funding-sources', label: t('funding.tabTitle', { count: fundingSources.length }) },
    { id: 'categories', label: t('settings.tabCategories', { count: categories.length }) },
    { id: 'periods', label: `${t('periods.tabTitle')} (${periodSummaries.filter((p) => p.isClosed).length})` },
    { id: 'units', label: t('settings.tabUnits', { count: units.length }) },
    { id: 'members', label: t('settings.tabMembers', { count: members.length }) },
  ];

  return (
    <div className="flex flex-col">
      {/* Top Control & Sub-Tab Strip */}
      <div className="bg-[#F7F8FA] border-b border-[#DFE3E8] px-3 sm:px-4 py-2 flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex items-center bg-white p-0.5 rounded-[3px] border border-[#C4CBD4] text-xs max-w-full overflow-x-auto no-scrollbar">
          {tabs.map((tab) => {
            const isActive = activeSubTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveSubTab(tab.id)}
                className={clsx(
                  'px-2.5 py-1.5 sm:py-1 rounded-[2px] font-medium transition-colors whitespace-nowrap shrink-0',
                  isActive
                    ? 'bg-[#1F2937] text-white'
                    : 'text-[#4B5563] hover:text-[#111827] hover:bg-[#F7F8FA]'
                )}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs font-medium text-[#6B7280]">
            {canManage ? t('settings.accessFull') : t('settings.accessLimited')}
          </span>
          {activeSubTab === 'members' && canManage && (
            <Button
              variant="primary"
              size="sm"
              onClick={() => setIsAddMemberOpen(true)}
              icon="fa-solid fa-user-plus"
            >
              {t('settings.addMember')}
            </Button>
          )}
        </div>
      </div>

      {/* Main Recessed Workspace Canvas */}
      <div className="bg-[#F4F5F7] p-3 sm:p-4 space-y-3 min-h-[calc(100vh-88px)]">
        {/* Row 1: 4-Column Group Telemetry Tiles */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="bg-white border border-[#DFE3E8] rounded-[4px] px-4 py-3">
            <span className="label-sm">{t('settings.tileBudget')}</span>
            <div className="text-lg sm:text-xl font-semibold tabular-data text-[#111827] mt-1">
              {formatCurrency(budgetLimit, groupCurrency, lang)}
            </div>
            <div className="text-[11px] text-[#6B7280] tabular-data mt-0.5 truncate">
              {groupCurrency} &bull; {t('admin.colCode')}: {group.slug}
            </div>
          </div>

          <div className="bg-white border border-[#DFE3E8] rounded-[4px] px-4 py-3">
            <span className="label-sm">{t('programs.title')}</span>
            <div className="text-lg sm:text-xl font-semibold tabular-data text-[#111827] mt-1">
              {programs.length}
            </div>
            <div className="text-[11px] text-[#6B7280] tabular-data mt-0.5 truncate">
              {t('programs.totalAllocated')}: {formatCurrency(totalProgramAllocation, activeCurrency, lang)}
            </div>
          </div>

          <div className="bg-white border border-[#DFE3E8] rounded-[4px] px-4 py-3">
            <span className="label-sm">{t('funding.title')}</span>
            <div className="text-lg sm:text-xl font-semibold tabular-data text-[#111827] mt-1">
              {fundingSources.length}
            </div>
            <div className="text-[11px] text-[#6B7280] tabular-data mt-0.5">
              {t('breakdown.catCount', { count: categories.length })} &bull; {units.length} {t('settings.tileUnits').toLowerCase()}
            </div>
          </div>

          <div className="bg-white border border-[#DFE3E8] rounded-[4px] px-4 py-3">
            <span className="label-sm">{t('settings.tileMembers')}</span>
            <div className="text-lg sm:text-xl font-semibold tabular-data text-[#111827] mt-1">
              {members.length}
            </div>
            <div className="text-[11px] text-[#6B7280] tabular-data mt-0.5">
              {managerCount} {t('role.GROUP_MANAGER').toLowerCase()} &bull; {editorCount} {t('role.EDITOR').toLowerCase()} &bull; {viewerCount} {t('role.VIEWER').toLowerCase()}
            </div>
          </div>
        </div>

        {/* Tab 1: Umum & Anggaran */}
        <SectionFade key={activeSubTab}>
        {activeSubTab === 'general' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-start">
            <div className="lg:col-span-7 bg-white border border-[#DFE3E8] rounded-[4px] overflow-hidden">
              <div className="px-4 py-2.5 border-b border-[#DFE3E8] bg-white">
                <h2 className="text-xs font-semibold uppercase tracking-[0.04em] text-[#374151]">
                  {t('settings.generalTitle')}
                </h2>
              </div>

              <div className="p-4">
                {groupSaveMsg && (
                  <div className="mb-4 p-2.5 bg-[#F7F8FA] border border-[#DFE3E8] text-[#111827] rounded-[3px] text-xs flex items-center gap-2">
                    <i className="fa-solid fa-check text-[#15803D]" />
                    <span>{groupSaveMsg}</span>
                  </div>
                )}

                <form onSubmit={handleSaveGroup} className="space-y-3.5">
                  <Input
                    label={t('settings.groupName')}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    disabled={!canManage}
                    required
                  />

                  <div>
                    <label className="block text-[11px] font-semibold text-[#374151] uppercase tracking-[0.03em] mb-1">
                      {t('settings.groupDesc')}
                    </label>
                    <textarea
                      rows={3}
                      className="w-full p-2 text-xs rounded-[3px] border border-[#C4CBD4] bg-white text-[#111827] focus:outline-none focus:border-[#1F2937]"
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      disabled={!canManage}
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-[#374151] uppercase tracking-[0.03em] mb-1">
                      {t('currency.defaultGroupLabel')}
                    </label>
                    <select
                      value={groupCurrency}
                      onChange={(e) => setGroupCurrency(e.target.value as CurrencyCode)}
                      disabled={!canManage}
                      className="w-full input-base"
                    >
                      {SUPPORTED_CURRENCIES.map((c) => (
                        <option key={c.code} value={c.code}>
                          {c.code} &mdash; {lang === 'en' ? c.nameEn : c.nameId} ({c.symbol})
                        </option>
                      ))}
                    </select>
                    <p className="text-[11px] text-[#6B7280] mt-1">
                      {groupCurrency !== activeCurrency
                        ? t('currency.changeWarning')
                        : t('currency.defaultGroupHint')}
                    </p>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-[#374151] uppercase tracking-[0.03em] mb-1">
                      {t('settings.budgetLimit')}
                    </label>
                    <input
                      type="text"
                      className="w-full input-base tabular-data font-semibold text-[#111827]"
                      value={formatCurrency(budgetLimit, groupCurrency, lang)}
                      onChange={(e) => setBudgetLimit(parseCurrencyInput(e.target.value, groupCurrency))}
                      disabled={!canManage}
                    />
                  </div>

                  {/* Approval Policy */}
                  <div className="p-3 bg-[#F7F8FA] border border-[#DFE3E8] rounded-[3px] space-y-2.5">
                    <div className="text-[11px] font-semibold uppercase tracking-[0.03em] text-[#374151]">
                      {t('approval.sectionTitle')}
                    </div>
                    <label className="flex items-center gap-2 text-xs text-[#111827] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={approvalEnabled === 1}
                        onChange={(e) => setApprovalEnabled(e.target.checked ? 1 : 0)}
                        disabled={!canManage}
                        className="rounded-[2px] border-[#C4CBD4]"
                      />
                      <span>{t('approval.enableLabel')}</span>
                    </label>
                    {approvalEnabled === 1 && (
                      <div>
                        <label className="block text-[11px] font-semibold text-[#374151] uppercase tracking-[0.03em] mb-1">
                          {t('approval.thresholdLabel')}
                        </label>
                        <input
                          type="text"
                          className="w-full input-base tabular-data font-semibold text-[#111827]"
                          value={formatCurrency(approvalThreshold, groupCurrency, lang)}
                          onChange={(e) => setApprovalThreshold(parseCurrencyInput(e.target.value, groupCurrency))}
                          disabled={!canManage}
                        />
                      </div>
                    )}
                  </div>

                  {canManage && (
                    <div className="pt-2 border-t border-[#ECEFF2] flex justify-end">
                      <Button type="submit" variant="primary" size="sm" isLoading={isSavingGroup}>
                        {t('common.save')}
                      </Button>
                    </div>
                  )}
                </form>
              </div>
            </div>

            <div className="lg:col-span-5 space-y-3">
              <div className="bg-white border border-[#DFE3E8] rounded-[4px] overflow-hidden">
                <div className="px-4 py-2.5 border-b border-[#DFE3E8] bg-white">
                  <h3 className="text-xs font-semibold uppercase tracking-[0.04em] text-[#374151]">
                    {t('settings.profileSummary')}
                  </h3>
                </div>
                <div className="divide-y divide-[#ECEFF2] text-xs">
                  <div className="px-4 py-2.5 flex items-center justify-between">
                    <span className="text-[#6B7280]">{t('settings.groupSlug')}</span>
                    <span className="font-medium text-[#111827] tabular-data">{group.slug}</span>
                  </div>
                  <div className="px-4 py-2.5 flex items-center justify-between">
                    <span className="text-[#6B7280]">{t('settings.opStatus')}</span>
                    <span className="inline-flex items-center gap-1.5 font-medium text-[#111827]">
                      <span
                        className={clsx(
                          'w-1.5 h-1.5 rounded-full',
                          group.isArchived === 1 ? 'bg-[#D97706]' : 'bg-[#15803D]'
                        )}
                      />
                      <span>{group.isArchived === 1 ? t('settings.archived') : t('settings.active')}</span>
                    </span>
                  </div>
                  <div className="px-4 py-2.5 flex items-center justify-between">
                    <span className="text-[#6B7280]">{t('settings.yourAccess')}</span>
                    <span className="font-medium text-[#111827]">
                      {canManage ? t('settings.fullManager') : t('settings.accessLimited')}
                    </span>
                  </div>
                  <div className="px-4 py-2.5 flex items-center justify-between">
                    <span className="text-[#6B7280]">{t('programs.totalAllocated')}</span>
                    <span className="font-semibold text-[#111827] tabular-data">
                      {formatCurrency(totalProgramAllocation, activeCurrency, lang)}
                    </span>
                  </div>
                </div>
              </div>

              <div className="bg-white border border-[#DFE3E8] rounded-[4px] overflow-hidden">
                <div className="px-4 py-2.5 border-b border-[#DFE3E8] bg-white">
                  <h3 className="text-xs font-semibold uppercase tracking-[0.04em] text-[#374151]">
                    {t('settings.webSettingsTitle')}
                  </h3>
                </div>
                <div className="p-4 space-y-4">
                  {/* Organization / Foundation Name */}
                  <form onSubmit={handleSaveOrg} className="space-y-2.5 pb-4 border-b border-[#ECEFF2]">
                    {orgMsg && (
                      <div className="p-2.5 bg-[#F7F8FA] border border-[#DFE3E8] text-[#111827] rounded-[3px] text-xs flex items-center gap-2">
                        <i className="fa-solid fa-check text-[#15803D]" />
                        <span>{orgMsg}</span>
                      </div>
                    )}
                    {orgError && (
                      <div className="p-2.5 bg-[#F7F8FA] border border-[#DFE3E8] text-[#111827] rounded-[3px] text-xs flex items-center gap-2">
                        <i className="fa-solid fa-triangle-exclamation text-[#B91C1C]" />
                        <span>{orgError}</span>
                      </div>
                    )}
                    <Input
                      label={t('settings.orgNameLabel')}
                      placeholder={t('settings.orgNamePlaceholder')}
                      value={orgInput}
                      onChange={(e) => setOrgInput(e.target.value)}
                      maxLength={80}
                      disabled={!canEditAppearance}
                    />
                    {canEditAppearance && (
                      <div className="flex justify-end">
                        <Button type="submit" variant="secondary" size="sm" isLoading={isSavingOrg}>
                          {t('common.save')}
                        </Button>
                      </div>
                    )}
                  </form>

                  {/* Login Screen Appearance */}
                  <form onSubmit={handleSaveAppearance} className="space-y-3">
                  {appearanceMsg && (
                    <div className="p-2.5 bg-[#F7F8FA] border border-[#DFE3E8] text-[#111827] rounded-[3px] text-xs flex items-center gap-2">
                      <i className="fa-solid fa-check text-[#15803D]" />
                      <span>{appearanceMsg}</span>
                    </div>
                  )}
                  {appearanceError && (
                    <div className="p-2.5 bg-[#F7F8FA] border border-[#DFE3E8] text-[#111827] rounded-[3px] text-xs flex items-center gap-2">
                      <i className="fa-solid fa-triangle-exclamation text-[#B91C1C]" />
                      <span>{appearanceError}</span>
                    </div>
                  )}

                  {/* Live Preview */}
                  <div className="relative h-28 rounded-[4px] border border-[#DFE3E8] overflow-hidden bg-[#F4F5F7] flex items-center justify-center">
                    {bgModeDraft !== 'none' && (
                      <>
                        <img
                          src={
                            bgModeDraft === 'custom' && loginAppearance.bgMode === 'custom' && loginAppearance.bgUrl
                              ? loginAppearance.bgUrl
                              : '/images/login-bg.jpg'
                          }
                          alt=""
                          className="absolute inset-0 w-full h-full object-cover scale-105"
                          style={{ filter: `blur(${bgBlurDraft}px)` }}
                        />
                        <div
                          className="absolute inset-0"
                          style={{ backgroundColor: `rgba(11, 15, 25, ${bgOverlayDraft / 100})` }}
                        />
                      </>
                    )}
                    <div className="relative z-10 w-24 h-16 rounded-[3px] bg-white/95 border border-[#DFE3E8] shadow-sm p-2 flex flex-col justify-between">
                      <div className="w-8 h-1.5 rounded bg-[#1F2937]" />
                      <div className="space-y-1">
                        <div className="w-full h-2 rounded bg-[#ECEFF2]" />
                        <div className="w-full h-2 rounded bg-[#ECEFF2]" />
                      </div>
                      <div className="w-full h-2.5 rounded bg-[#1F2937]" />
                    </div>
                  </div>

                  {/* Mode Switcher */}
                  <div>
                    <span className="block text-[11px] font-semibold text-[#374151] uppercase tracking-[0.03em] mb-1">
                      {t('settings.loginBgMode')}
                    </span>
                    <div className="grid grid-cols-3 gap-1 bg-[#F7F8FA] p-0.5 rounded-[3px] border border-[#DFE3E8]">
                      {(
                        [
                          { id: 'default', label: t('settings.loginBgDefault') },
                          { id: 'custom', label: t('settings.loginBgCustom') },
                          { id: 'none', label: t('settings.loginBgNone') },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          disabled={!canEditAppearance}
                          onClick={() => setBgModeDraft(opt.id)}
                          className={clsx(
                            'h-7 rounded-[2px] text-xs font-medium transition-colors disabled:opacity-50',
                            bgModeDraft === opt.id
                              ? 'bg-[#1F2937] text-white'
                              : 'text-[#4B5563] hover:text-[#111827]'
                          )}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {bgModeDraft !== 'none' && (
                    <div className="grid grid-cols-2 gap-3 pt-1">
                      <div>
                        <div className="flex items-center justify-between text-[11px] text-[#374151] mb-1">
                          <span className="font-medium">{t('settings.loginBgBlur')}</span>
                          <span className="tabular-data text-[#6B7280]">{bgBlurDraft}px</span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={24}
                          value={bgBlurDraft}
                          disabled={!canEditAppearance}
                          onChange={(e) => setBgBlurDraft(Number(e.target.value))}
                          className="w-full accent-[#1F2937] cursor-pointer"
                        />
                      </div>
                      <div>
                        <div className="flex items-center justify-between text-[11px] text-[#374151] mb-1">
                          <span className="font-medium">{t('settings.loginBgOverlay')}</span>
                          <span className="tabular-data text-[#6B7280]">{bgOverlayDraft}%</span>
                        </div>
                        <input
                          type="range"
                          min={20}
                          max={80}
                          value={bgOverlayDraft}
                          disabled={!canEditAppearance}
                          onChange={(e) => setBgOverlayDraft(Number(e.target.value))}
                          className="w-full accent-[#1F2937] cursor-pointer"
                        />
                      </div>
                    </div>
                  )}

                  {canEditAppearance && (
                    <div>
                      <label className="inline-flex items-center gap-1.5 h-8 px-3 rounded-[3px] border border-[#C4CBD4] bg-white hover:bg-[#F7F8FA] text-xs font-medium text-[#1F2937] cursor-pointer transition-colors">
                        <i className="fa-solid fa-image text-[11px]" />
                        <span>{t('settings.loginBgUpload')}</span>
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) handleUploadLoginBg(f);
                            e.target.value = '';
                          }}
                        />
                      </label>
                      <p className="text-[11px] text-[#6B7280] mt-1.5 leading-relaxed">
                        {t('settings.loginBgHint')}
                      </p>
                    </div>
                  )}

                  {canEditAppearance && (
                    <div className="pt-2 border-t border-[#ECEFF2] flex items-center justify-between gap-2">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={handleResetLoginBg}
                        disabled={isSavingAppearance}
                      >
                        {t('settings.brandReset')}
                      </Button>
                      <Button type="submit" variant="primary" size="sm" isLoading={isSavingAppearance}>
                        {t('common.save')}
                      </Button>
                    </div>
                  )}
                  </form>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Tab 1b: Rekening Kas */}
        {activeSubTab === 'accounts' && (
          <div className="space-y-3">
            {canManage && (
              <form
                onSubmit={handleAddAccount}
                className="bg-white border border-[#DFE3E8] rounded-[4px] p-3 space-y-2.5"
              >
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
                  <div className="sm:col-span-3">
                    <Input
                      label={t('accounts.colName')}
                      placeholder={t('accounts.namePlaceholder')}
                      value={newAccName}
                      onChange={(e) => setNewAccName(e.target.value)}
                      required
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-semibold text-[#374151] uppercase tracking-[0.03em] mb-1">
                      {t('accounts.colType')}
                    </label>
                    <select
                      value={newAccType}
                      onChange={(e) => setNewAccType(e.target.value as any)}
                      className="w-full input-base"
                    >
                      <option value="CASH">{t('accounts.typeCash')}</option>
                      <option value="BANK">{t('accounts.typeBank')}</option>
                      <option value="EWALLET">{t('accounts.typeEwallet')}</option>
                      <option value="PETTY_CASH">{t('accounts.typePettyCash')}</option>
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-semibold text-[#374151] uppercase tracking-[0.03em] mb-1">
                      {t('accounts.bankName')}
                    </label>
                    {!isAddingBank ? (
                      <select
                        value={newAccBank}
                        onChange={(e) => {
                          if (e.target.value === '__ADD_BANK__') {
                            setIsAddingBank(true);
                            setNewBankDraft('');
                          } else {
                            setNewAccBank(e.target.value);
                          }
                        }}
                        className="w-full input-base"
                      >
                        <option value="">{t('accounts.bankSelect')}</option>
                        {savedBanks.map((b) => (
                          <option key={b.id} value={b.name}>
                            {b.name}
                          </option>
                        ))}
                        {newAccBank && !savedBanks.some((b) => b.name === newAccBank) && (
                          <option value={newAccBank}>{newAccBank}</option>
                        )}
                        <option value="__ADD_BANK__">{t('accounts.bankCustomOption')}</option>
                      </select>
                    ) : (
                      <div className="flex items-center gap-1">
                        <input
                          type="text"
                          placeholder={t('accounts.bankCustomPlaceholder')}
                          className="w-full input-base"
                          value={newBankDraft}
                          onChange={(e) => setNewBankDraft(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleQuickCreateBank(newBankDraft, 'ADD');
                            }
                          }}
                          autoFocus
                        />
                        <button
                          type="button"
                          disabled={isSavingBank || newBankDraft.trim().length < 2}
                          onClick={() => handleQuickCreateBank(newBankDraft, 'ADD')}
                          className="px-2 h-8 bg-[#1F2937] text-white hover:bg-[#111827] rounded-[3px] text-xs disabled:opacity-40"
                          title={t('common.add')}
                        >
                          <i className="fa-solid fa-check" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setIsAddingBank(false)}
                          className="px-2 h-8 border border-[#C4CBD4] text-[#4B5563] hover:text-[#111827] rounded-[3px] text-xs"
                          title={t('common.cancel')}
                        >
                          <i className="fa-solid fa-xmark" />
                        </button>
                      </div>
                    )}
                  </div>
                  <div className="sm:col-span-2">
                    <Input
                      label={t('accounts.colNumber')}
                      placeholder={t('accounts.numberPlaceholder')}
                      value={newAccNumber}
                      onChange={(e) => setNewAccNumber(e.target.value)}
                    />
                  </div>
                  <div className="sm:col-span-1">
                    <label className="block text-[11px] font-semibold text-[#374151] uppercase tracking-[0.03em] mb-1">
                      {t('currency.label')}
                    </label>
                    <select
                      value={newAccCurrency}
                      onChange={(e) => {
                        setNewAccCurrency(e.target.value);
                        setNewAccBalance(0);
                        setNewAccBalanceText('');
                        setNewAccRate('');
                      }}
                      className="w-full input-base"
                    >
                      <option value="">{activeCurrency}</option>
                      {SUPPORTED_CURRENCIES.map((c) => (
                        <option key={c.code} value={c.code}>
                          {c.code}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="sm:col-span-1">
                    <label className="block text-[11px] font-semibold text-[#374151] uppercase tracking-[0.03em] mb-1 truncate">
                      {t('accounts.colInitial')}
                    </label>
                    <input
                      type="text"
                      className="w-full input-base tabular-data"
                      value={
                        getCurrencyDecimals(newAccCurrency || activeCurrency) === 0
                          ? newAccBalance
                            ? formatCurrency(newAccBalance, newAccCurrency || activeCurrency, lang)
                            : ''
                          : newAccBalanceText
                      }
                      onChange={(e) => {
                        const targetCurr = newAccCurrency || activeCurrency;
                        setNewAccBalance(parseCurrencyInput(e.target.value, targetCurr));
                        setNewAccBalanceText(e.target.value.replace(/[^0-9.,]/g, ''));
                      }}
                      placeholder={getCurrencyPlaceholder(newAccCurrency || activeCurrency)}
                    />
                  </div>
                  <div className="sm:col-span-1">
                    <Button type="submit" variant="primary" size="sm" isLoading={isAddingAcc} icon="fa-solid fa-plus" className="w-full">
                      {t('common.add')}
                    </Button>
                  </div>
                </div>

                {savedBanks.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-1 text-[11px]">
                    <span className="text-[#6B7280] font-medium">{t('accounts.savedBanksTitle')}:</span>
                    {savedBanks.map((b) => (
                      <span
                        key={b.id}
                        className={clsx(
                          'inline-flex items-center gap-1 px-2 py-0.5 rounded-[3px] border text-[11px] transition-colors',
                          newAccBank === b.name
                            ? 'bg-[#1F2937] text-white border-[#1F2937]'
                            : 'bg-[#F7F8FA] text-[#374151] border-[#DFE3E8]'
                        )}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setNewAccBank(b.name);
                            setIsAddingBank(false);
                          }}
                          className="hover:underline"
                        >
                          {b.name}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteBank(b)}
                          className="opacity-60 hover:opacity-100 ml-0.5"
                          title={t('common.delete')}
                        >
                          <i className="fa-solid fa-xmark text-[9px]" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}

                {newAccBalance > 0 && (
                  <div className="pt-2 border-t border-[#ECEFF2] grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center">
                    <div className="sm:col-span-3">
                      <Input
                        label={t('accounts.openingDate')}
                        type="date"
                        value={newAccDate}
                        onChange={(e) => setNewAccDate(e.target.value)}
                      />
                    </div>
                    {newAccCurrency && newAccCurrency !== activeCurrency && (
                      <div className="sm:col-span-4">
                        <label className="block text-[11px] font-semibold text-[#374151] uppercase tracking-[0.03em] mb-1">
                          1 {newAccCurrency} = ({activeCurrency}) <span className="text-[#C92A2A]">*</span>
                        </label>
                        <div className="flex items-center gap-2">
                          <input
                            type="number"
                            step="any"
                            min="0.000001"
                            value={newAccRate}
                            onChange={(e) => setNewAccRate(e.target.value)}
                            placeholder="0"
                            className="w-28 input-base tabular-data font-semibold"
                            required
                          />
                          <span className="text-[11px] text-[#6B7280] tabular-data truncate">
                            {parseFloat(newAccRate) > 0
                              ? formatCurrency(roundForCurrency(newAccBalance * parseFloat(newAccRate), activeCurrency), activeCurrency, lang)
                              : '-'}
                          </span>
                        </div>
                      </div>
                    )}
                    <div className={newAccCurrency && newAccCurrency !== activeCurrency ? 'sm:col-span-5' : 'sm:col-span-9'}>
                      <label className="flex items-center gap-2 text-xs text-[#374151] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={newAccRecordAsIncome}
                          onChange={(e) => setNewAccRecordAsIncome(e.target.checked)}
                          className="rounded-[2px] border-[#C4CBD4]"
                        />
                        <span>{t('accounts.recordAsIncome')}</span>
                      </label>
                    </div>
                  </div>
                )}
              </form>
            )}

            <div className="bg-white border border-[#DFE3E8] rounded-[4px] overflow-hidden">
              <div className="px-4 py-2.5 border-b border-[#DFE3E8] bg-white flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <h2 className="text-xs font-semibold uppercase tracking-[0.04em] text-[#374151]">
                    {t('accounts.title')}
                  </h2>
                  <span className="text-xs text-[#6B7280] tabular-data">{accounts.length}</span>
                </div>
                {canEditCashflow && accounts.length > 0 && (
                  <div className="flex items-center gap-1.5">
                    <Button
                      type="button"
                      variant="primary"
                      size="sm"
                      icon="fa-solid fa-plus"
                      onClick={() =>
                        setTxModalInitial({
                          type: 'INCOME',
                          accountId: accounts.find((a) => a.isDefault === 1)?.id || accounts[0]?.id,
                          entryMode: 'LUMP_SUM',
                        })
                      }
                    >
                      {t('accounts.cashInBtn')}
                    </Button>
                    {accounts.length >= 2 && (
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        icon="fa-solid fa-right-left"
                        onClick={() =>
                          setTxModalInitial({
                            type: 'TRANSFER',
                            accountId: accounts.find((a) => a.isDefault === 1)?.id || accounts[0]?.id,
                            entryMode: 'LUMP_SUM',
                          })
                        }
                      >
                        {t('accounts.transferBtn')}
                      </Button>
                    )}
                  </div>
                )}
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="h-8 bg-[#F7F8FA] border-b border-[#DFE3E8]">
                      <th className="px-3 label-sm whitespace-nowrap">{t('accounts.colName')}</th>
                      <th className="px-3 label-sm whitespace-nowrap">{t('accounts.bankName')}</th>
                      <th className="px-3 label-sm whitespace-nowrap">{t('accounts.colType')}</th>
                      <th className="px-3 label-sm whitespace-nowrap">{t('accounts.colNumber')}</th>
                      <th className="px-3 text-right label-sm whitespace-nowrap">{t('accounts.colInitial')}</th>
                      <th className="px-3 text-right label-sm whitespace-nowrap">{t('accounts.colIn')}</th>
                      <th className="px-3 text-right label-sm whitespace-nowrap">{t('accounts.colOut')}</th>
                      <th className="px-3 text-right label-sm whitespace-nowrap">{t('accounts.colCurrent')}</th>
                      <th className="px-3 label-sm whitespace-nowrap">{t('accounts.colDefault')}</th>
                      {(canManage || canEditCashflow) && (
                        <th className="px-3 text-right label-sm whitespace-nowrap">{t('ledger.colAction')}</th>
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {accounts.map((acc) => (
                      <tr key={acc.id} className="h-9 border-b border-[#ECEFF2] last:border-b-0 hover:bg-[#F7F8FA] transition-colors">
                        <td className="py-2 px-3 font-medium text-[#111827]">
                          {acc.name}
                          {acc.currency && acc.currency !== activeCurrency && (
                            <span className="ml-1.5 text-[10px] font-semibold text-[#6B7280] tabular-data">
                              ({acc.currency})
                            </span>
                          )}
                        </td>
                        <td className="py-2 px-3 text-[#374151]">{acc.bankName || '-'}</td>
                        <td className="py-2 px-3 text-[#4B5563]">{acc.accountType}</td>
                        <td className="py-2 px-3 text-[#6B7280] tabular-data">{acc.accountNumber || '-'}</td>
                        <td className="py-2 px-3 text-right tabular-data text-[#4B5563]">
                          <div>{formatCurrency(acc.initialBalance, activeCurrency, lang)}</div>
                          {acc.openingConversionNote && (
                            <div className="text-[10px] text-[#6B7280] font-normal whitespace-nowrap">
                              {acc.openingConversionNote}
                            </div>
                          )}
                        </td>
                        <td className="py-2 px-3 text-right tabular-data text-[#15803D]">
                          {formatCurrency(acc.totalIn || 0, activeCurrency, lang)}
                        </td>
                        <td className="py-2 px-3 text-right tabular-data text-[#4B5563]">
                          {formatCurrency(acc.totalOut || 0, activeCurrency, lang)}
                        </td>
                        <td className="py-2 px-3 text-right tabular-data font-semibold text-[#111827]">
                          {formatCurrency(acc.currentBalance, activeCurrency, lang)}
                        </td>
                        <td className="py-2 px-3">
                          {acc.isDefault === 1 ? (
                            <span className="px-1.5 py-0.5 rounded-[2px] bg-[#ECEEF2] text-[#111827] text-[10px] font-semibold">
                              {t('accounts.defaultBadge')}
                            </span>
                          ) : canManage ? (
                            <button
                              type="button"
                              onClick={() => handleSetDefaultAccount(acc.id)}
                              className="text-[11px] text-[#4B5563] hover:text-[#111827] hover:underline"
                            >
                              {t('accounts.setDefault')}
                            </button>
                          ) : (
                            '-'
                          )}
                        </td>
                        {(canManage || canEditCashflow) && (
                          <td className="py-2 px-3 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1">
                              {canEditCashflow && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setTxModalInitial({
                                      type: 'INCOME',
                                      accountId: acc.id,
                                      currency: (acc.currency as CurrencyCode) || activeCurrency,
                                      entryMode: 'LUMP_SUM',
                                    })
                                  }
                                  className="px-2 h-6 rounded-[3px] border border-[#C4CBD4] bg-white hover:bg-[#ECEEF2] text-[11px] font-medium text-[#111827] inline-flex items-center gap-1"
                                  title={t('accounts.cashInBtn')}
                                >
                                  <i className="fa-solid fa-plus text-[9px]" />
                                  <span>{t('accounts.cashInBtn')}</span>
                                </button>
                              )}
                              {canManage && (
                                <button
                                  type="button"
                                  onClick={() => handleOpenEditAccount(acc)}
                                  className="w-6 h-6 rounded-[3px] text-[#6B7280] hover:text-[#111827] hover:bg-[#ECEEF2] inline-flex items-center justify-center"
                                  title={t('accounts.editAccountBtn')}
                                >
                                  <i className="fa-solid fa-pen text-[10px]" />
                                </button>
                              )}
                              {canManage && (
                                <button
                                  type="button"
                                  onClick={() => handleDeleteAccount(acc)}
                                  className="w-6 h-6 rounded-[3px] text-[#9CA3AF] hover:text-[#111827] hover:bg-[#ECEEF2] inline-flex items-center justify-center"
                                  title={t('ledger.deleteTx')}
                                >
                                  <i className="fa-regular fa-trash-can text-[11px]" />
                                </button>
                              )}
                            </div>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* Tab: Program & Pagu Anggaran */}
        {activeSubTab === 'programs' && (
          <div className="bg-white border border-[#DFE3E8] rounded-[4px] overflow-hidden">
            <div className="px-4 py-2.5 border-b border-[#DFE3E8] bg-white flex items-center justify-between">
              <h2 className="text-xs font-semibold uppercase tracking-[0.04em] text-[#374151]">
                {t('programs.title')}
              </h2>
              <span className="text-xs text-[#6B7280] tabular-data">
                {t('programs.totalAllocated')}: {formatCurrency(totalProgramAllocation, activeCurrency, lang)}
              </span>
            </div>

            {canManage && (
              <form
                onSubmit={handleAddProgram}
                className="px-4 py-3 bg-[#F7F8FA] border-b border-[#DFE3E8] grid grid-cols-1 sm:grid-cols-12 items-end gap-2.5"
              >
                <div className="sm:col-span-4">
                  <Input
                    label={t('programs.newName')}
                    placeholder={t('programs.namePlaceholder')}
                    value={newProgName}
                    onChange={(e) => setNewProgName(e.target.value)}
                    required
                  />
                </div>
                <div className="sm:col-span-3">
                  <label className="block text-[11px] font-semibold text-[#374151] uppercase tracking-[0.03em] mb-1">
                    {t('programs.newBudget')} ({activeCurrency})
                  </label>
                  <input
                    type="text"
                    className="w-full input-base tabular-data text-[#111827]"
                    placeholder={getCurrencyPlaceholder(activeCurrency)}
                    value={newProgBudget ? formatCurrency(newProgBudget, activeCurrency, lang) : ''}
                    onChange={(e) => setNewProgBudget(parseCurrencyInput(e.target.value, activeCurrency))}
                  />
                </div>
                <div className="sm:col-span-3">
                  <Input
                    label={t('settings.groupDesc')}
                    placeholder={t('programs.descPlaceholder')}
                    value={newProgDesc}
                    onChange={(e) => setNewProgDesc(e.target.value)}
                  />
                </div>
                <div className="sm:col-span-2">
                  <Button type="submit" variant="primary" size="md" className="w-full" isLoading={isAddingProg} icon="fa-solid fa-plus">
                    {t('programs.addBtn')}
                  </Button>
                </div>
              </form>
            )}

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="h-8 bg-[#F7F8FA] border-b border-[#DFE3E8]">
                    <th className="px-3 w-10 text-center label-sm whitespace-nowrap">#</th>
                    <th className="px-3 label-sm whitespace-nowrap">{t('programs.colProgram')}</th>
                    <th className="px-3 text-right label-sm whitespace-nowrap">{t('programs.colBudget')}</th>
                    <th className="px-3 text-right label-sm whitespace-nowrap">{t('programs.colSpent')}</th>
                    <th className="px-3 text-right label-sm whitespace-nowrap">{t('programs.colRemaining')}</th>
                    <th className="px-3 text-right label-sm whitespace-nowrap">{t('programs.colUtil')}</th>
                    {canManage && <th className="px-3 text-right label-sm whitespace-nowrap">{t('ledger.colAction')}</th>}
                  </tr>
                </thead>
                <tbody>
                  {programs.length === 0 ? (
                    <tr>
                      <td colSpan={canManage ? 7 : 6} className="px-4 py-8 text-center text-xs text-[#6B7280]">
                        {t('programs.empty')}
                      </td>
                    </tr>
                  ) : (
                    programs.map((p, idx) => {
                      const isEditingProg = editingProgId === p.id;
                      const remaining = p.remainingBudget ?? p.budgetAllocation;
                      const isNegative = remaining < 0;
                      return (
                        <tr key={p.id} className="h-9 border-b border-[#ECEFF2] last:border-b-0 hover:bg-[#F7F8FA] transition-colors">
                          <td className="px-3 text-center tabular-data text-[#6B7280]">{idx + 1}</td>
                          <td className="px-3 font-medium text-[#111827]">
                            {isEditingProg ? (
                              <div className="flex flex-col gap-1 py-1">
                                <input
                                  type="text"
                                  className="h-7 px-2 w-full max-w-[240px] rounded-[3px] border border-[#C4CBD4] bg-white text-xs text-[#111827]"
                                  value={editProgName}
                                  onChange={(e) => setEditProgName(e.target.value)}
                                />
                                <input
                                  type="text"
                                  placeholder={t('programs.descPlaceholder')}
                                  className="h-7 px-2 w-full max-w-[240px] rounded-[3px] border border-[#C4CBD4] bg-white text-[11px] text-[#4B5563]"
                                  value={editProgDesc}
                                  onChange={(e) => setEditProgDesc(e.target.value)}
                                />
                              </div>
                            ) : (
                              <div>
                                <div>{p.name}</div>
                                {p.description && <div className="text-[11px] font-normal text-[#6B7280]">{p.description}</div>}
                              </div>
                            )}
                          </td>
                          <td className="px-3 text-right tabular-data text-[#111827] font-medium whitespace-nowrap">
                            {isEditingProg ? (
                              <input
                                type="text"
                                className="h-7 px-2 w-32 text-right rounded-[3px] border border-[#C4CBD4] bg-white text-xs tabular-data"
                                value={editProgBudget ? formatCurrency(editProgBudget, activeCurrency, lang) : ''}
                                onChange={(e) => setEditProgBudget(parseCurrencyInput(e.target.value, activeCurrency))}
                              />
                            ) : (
                              formatCurrency(p.budgetAllocation, activeCurrency, lang)
                            )}
                          </td>
                          <td className="px-3 text-right tabular-data text-[#374151] whitespace-nowrap">
                            <div>{formatCurrency(p.expenseTotal || 0, activeCurrency, lang)}</div>
                            {(p.settlementTotal || 0) > 0 && (
                              <div className="text-[10px] text-[#6B7280]">
                                {t('programs.settledNote', {
                                  amount: formatCurrency(p.settlementTotal || 0, activeCurrency, lang),
                                })}
                              </div>
                            )}
                          </td>
                          <td className={clsx('px-3 text-right tabular-data font-semibold whitespace-nowrap', isNegative ? 'text-[#B91C1C]' : 'text-[#111827]')}>
                            {formatCurrency(remaining, activeCurrency, lang)}
                          </td>
                          <td className="px-3 text-right tabular-data text-[#4B5563] whitespace-nowrap">
                            {p.budgetAllocation > 0 ? `${p.utilizationPct ?? 0}%` : '-'}
                          </td>
                          {canManage && (
                            <td className="px-3 text-right whitespace-nowrap">
                              {isEditingProg ? (
                                <div className="inline-flex items-center gap-1">
                                  <button
                                    type="button"
                                    disabled={isSavingProg || !editProgName.trim()}
                                    onClick={() => handleUpdateProgram(p.id)}
                                    className="w-6 h-6 rounded-[3px] text-[#15803D] hover:bg-[#ECEEF2] inline-flex items-center justify-center disabled:opacity-40"
                                  >
                                    <i className="fa-solid fa-check text-[11px]" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setEditingProgId(null)}
                                    className="w-6 h-6 rounded-[3px] text-[#6B7280] hover:text-[#111827] hover:bg-[#ECEEF2] inline-flex items-center justify-center"
                                  >
                                    <i className="fa-solid fa-xmark text-[11px]" />
                                  </button>
                                </div>
                              ) : (
                                <div className="inline-flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingProgId(p.id);
                                      setEditProgName(p.name);
                                      setEditProgBudget(p.budgetAllocation || 0);
                                      setEditProgDesc(p.description || '');
                                    }}
                                    className="w-6 h-6 rounded-[3px] text-[#9CA3AF] hover:text-[#111827] hover:bg-[#ECEEF2] inline-flex items-center justify-center"
                                  >
                                    <i className="fa-regular fa-pen-to-square text-[11px]" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteProgram(p)}
                                    className="w-6 h-6 rounded-[3px] text-[#9CA3AF] hover:text-[#111827] hover:bg-[#ECEEF2] inline-flex items-center justify-center"
                                  >
                                    <i className="fa-regular fa-trash-can text-[11px]" />
                                  </button>
                                </div>
                              )}
                            </td>
                          )}
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Tab: Sumber Dana */}
        {activeSubTab === 'funding-sources' && (
          <div className="bg-white border border-[#DFE3E8] rounded-[4px] overflow-hidden">
            <div className="px-4 py-2.5 border-b border-[#DFE3E8] bg-white flex items-center justify-between">
              <h2 className="text-xs font-semibold uppercase tracking-[0.04em] text-[#374151]">
                {t('funding.title')}
              </h2>
              <span className="text-xs text-[#6B7280] tabular-data">{fundingSources.length}</span>
            </div>

            {canManage && (
              <form
                onSubmit={handleAddFundingSource}
                className="px-4 py-3 bg-[#F7F8FA] border-b border-[#DFE3E8] grid grid-cols-1 sm:grid-cols-12 items-end gap-2.5"
              >
                <div className="sm:col-span-4">
                  <Input
                    label={t('funding.newName')}
                    placeholder={t('funding.namePlaceholder')}
                    value={newFundName}
                    onChange={(e) => setNewFundName(e.target.value)}
                    required
                  />
                </div>
                <div className="sm:col-span-3">
                  <label className="block text-[11px] font-semibold text-[#374151] uppercase tracking-[0.03em] mb-1">
                    {t('funding.colType')}
                  </label>
                  <select
                    value={newFundType}
                    onChange={(e) => setNewFundType(e.target.value as FundingSourceType)}
                    className="w-full input-base"
                  >
                    <option value="DONOR">{t('funding.typeDONOR')}</option>
                    <option value="FOUNDATION">{t('funding.typeFOUNDATION')}</option>
                    <option value="GRANT">{t('funding.typeGRANT')}</option>
                    <option value="INTERNAL">{t('funding.typeINTERNAL')}</option>
                    <option value="OTHER">{t('funding.typeOTHER')}</option>
                  </select>
                </div>
                <div className="sm:col-span-3">
                  <Input
                    label={t('settings.groupDesc')}
                    placeholder={t('programs.descPlaceholder')}
                    value={newFundDesc}
                    onChange={(e) => setNewFundDesc(e.target.value)}
                  />
                </div>
                <div className="sm:col-span-2">
                  <Button type="submit" variant="primary" size="md" className="w-full" isLoading={isAddingFund} icon="fa-solid fa-plus">
                    {t('funding.addBtn')}
                  </Button>
                </div>
              </form>
            )}

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="h-8 bg-[#F7F8FA] border-b border-[#DFE3E8]">
                    <th className="px-3 w-10 text-center label-sm whitespace-nowrap">#</th>
                    <th className="px-3 label-sm whitespace-nowrap">{t('funding.colSource')}</th>
                    <th className="px-3 label-sm whitespace-nowrap">{t('funding.colType')}</th>
                    <th className="px-3 text-right label-sm whitespace-nowrap">{t('accounts.colIn')}</th>
                    <th className="px-3 text-right label-sm whitespace-nowrap">{t('accounts.colOut')}</th>
                    <th className="px-3 text-right label-sm whitespace-nowrap">{t('breakdown.colTx')}</th>
                    {canManage && <th className="px-3 text-right label-sm whitespace-nowrap">{t('ledger.colAction')}</th>}
                  </tr>
                </thead>
                <tbody>
                  {fundingSources.length === 0 ? (
                    <tr>
                      <td colSpan={canManage ? 7 : 6} className="px-4 py-8 text-center text-xs text-[#6B7280]">
                        {t('funding.empty')}
                      </td>
                    </tr>
                  ) : (
                    fundingSources.map((s, idx) => {
                      const isEditingFund = editingFundId === s.id;
                      const typeLabel = t(`funding.type${s.sourceType}` as any);
                      return (
                        <tr key={s.id} className="h-9 border-b border-[#ECEFF2] last:border-b-0 hover:bg-[#F7F8FA] transition-colors">
                          <td className="px-3 text-center tabular-data text-[#6B7280]">{idx + 1}</td>
                          <td className="px-3 font-medium text-[#111827]">
                            {isEditingFund ? (
                              <div className="flex flex-col gap-1 py-1">
                                <input
                                  type="text"
                                  className="h-7 px-2 w-full max-w-[240px] rounded-[3px] border border-[#C4CBD4] bg-white text-xs text-[#111827]"
                                  value={editFundName}
                                  onChange={(e) => setEditFundName(e.target.value)}
                                />
                                <input
                                  type="text"
                                  placeholder={t('programs.descPlaceholder')}
                                  className="h-7 px-2 w-full max-w-[240px] rounded-[3px] border border-[#C4CBD4] bg-white text-[11px] text-[#4B5563]"
                                  value={editFundDesc}
                                  onChange={(e) => setEditFundDesc(e.target.value)}
                                />
                              </div>
                            ) : (
                              <div>
                                <div>{s.name}</div>
                                {s.description && <div className="text-[11px] font-normal text-[#6B7280]">{s.description}</div>}
                              </div>
                            )}
                          </td>
                          <td className="px-3 text-[#4B5563] whitespace-nowrap">
                            {isEditingFund ? (
                              <select
                                value={editFundType}
                                onChange={(e) => setEditFundType(e.target.value as FundingSourceType)}
                                className="h-7 px-2 rounded-[3px] border border-[#C4CBD4] bg-white text-xs"
                              >
                                <option value="DONOR">{t('funding.typeDONOR')}</option>
                                <option value="FOUNDATION">{t('funding.typeFOUNDATION')}</option>
                                <option value="GRANT">{t('funding.typeGRANT')}</option>
                                <option value="INTERNAL">{t('funding.typeINTERNAL')}</option>
                                <option value="OTHER">{t('funding.typeOTHER')}</option>
                              </select>
                            ) : (
                              typeLabel
                            )}
                          </td>
                          <td className="px-3 text-right tabular-data text-[#15803D] font-medium whitespace-nowrap">
                            {formatCurrency(s.incomeTotal || 0, activeCurrency, lang)}
                          </td>
                          <td className="px-3 text-right tabular-data text-[#374151] whitespace-nowrap">
                            {formatCurrency(s.expenseTotal || 0, activeCurrency, lang)}
                          </td>
                          <td className="px-3 text-right tabular-data text-[#4B5563]">{s.txCount || 0}</td>
                          {canManage && (
                            <td className="px-3 text-right whitespace-nowrap">
                              {isEditingFund ? (
                                <div className="inline-flex items-center gap-1">
                                  <button
                                    type="button"
                                    disabled={isSavingFund || !editFundName.trim()}
                                    onClick={() => handleUpdateFundingSource(s.id)}
                                    className="w-6 h-6 rounded-[3px] text-[#15803D] hover:bg-[#ECEEF2] inline-flex items-center justify-center disabled:opacity-40"
                                  >
                                    <i className="fa-solid fa-check text-[11px]" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setEditingFundId(null)}
                                    className="w-6 h-6 rounded-[3px] text-[#6B7280] hover:text-[#111827] hover:bg-[#ECEEF2] inline-flex items-center justify-center"
                                  >
                                    <i className="fa-solid fa-xmark text-[11px]" />
                                  </button>
                                </div>
                              ) : (
                                <div className="inline-flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingFundId(s.id);
                                      setEditFundName(s.name);
                                      setEditFundType(s.sourceType);
                                      setEditFundDesc(s.description || '');
                                    }}
                                    className="w-6 h-6 rounded-[3px] text-[#9CA3AF] hover:text-[#111827] hover:bg-[#ECEEF2] inline-flex items-center justify-center"
                                  >
                                    <i className="fa-regular fa-pen-to-square text-[11px]" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteFundingSource(s)}
                                    className="w-6 h-6 rounded-[3px] text-[#9CA3AF] hover:text-[#111827] hover:bg-[#ECEEF2] inline-flex items-center justify-center"
                                  >
                                    <i className="fa-regular fa-trash-can text-[11px]" />
                                  </button>
                                </div>
                              )}
                            </td>
                          )}
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Tab 1c: Tutup Buku Periode */}
        {activeSubTab === 'periods' && (
          <div className="space-y-3">
            {canManage && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (closeMonth) handleClosePeriod(closeMonth, closeNote);
                }}
                className="bg-white border border-[#DFE3E8] rounded-[4px] p-3 flex flex-wrap items-end gap-2"
              >
                <div>
                  <label className="block text-[11px] font-semibold text-[#374151] uppercase tracking-[0.03em] mb-1">
                    {t('periods.colPeriod')}
                  </label>
                  <input
                    type="month"
                    value={closeMonth}
                    onChange={(e) => setCloseMonth(e.target.value)}
                    required
                    className="input-base tabular-data"
                  />
                </div>
                <div className="flex-1 min-w-[180px]">
                  <Input
                    label={t('modal.notes')}
                    placeholder={t('periods.notePlaceholder')}
                    value={closeNote}
                    onChange={(e) => setCloseNote(e.target.value)}
                  />
                </div>
                <Button type="submit" variant="primary" size="sm" isLoading={isClosingPeriod} icon="fa-solid fa-lock">
                  {t('periods.closeBtn')}
                </Button>
              </form>
            )}

            <div className="bg-white border border-[#DFE3E8] rounded-[4px] overflow-hidden">
              <div className="px-4 py-2.5 border-b border-[#DFE3E8] bg-white flex items-center justify-between">
                <h2 className="text-xs font-semibold uppercase tracking-[0.04em] text-[#374151]">
                  {t('periods.tabTitle')}
                </h2>
                <span className="text-xs text-[#6B7280] tabular-data">{periodSummaries.length}</span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="h-8 bg-[#F7F8FA] border-b border-[#DFE3E8]">
                      <th className="px-3 label-sm whitespace-nowrap">{t('periods.colPeriod')}</th>
                      <th className="px-3 text-right label-sm whitespace-nowrap">{t('periods.colTx')}</th>
                      <th className="px-3 text-right label-sm whitespace-nowrap">{t('reports.colOutflow')}</th>
                      <th className="px-3 text-right label-sm whitespace-nowrap">{t('reports.colInflow')}</th>
                      <th className="px-3 label-sm whitespace-nowrap">{t('periods.colStatus')}</th>
                      <th className="px-3 label-sm whitespace-nowrap">{t('periods.colClosedBy')}</th>
                      {canManage && <th className="px-3 text-right label-sm whitespace-nowrap">{t('ledger.colAction')}</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {periodSummaries.map((p) => (
                      <tr key={p.period} className="h-9 border-b border-[#ECEFF2] last:border-b-0 hover:bg-[#F7F8FA] transition-colors">
                        <td className="py-2 px-3 font-semibold tabular-data text-[#111827]">{p.period}</td>
                        <td className="py-2 px-3 text-right tabular-data text-[#4B5563]">
                          {p.txCount}
                          {p.pendingCount > 0 && (
                            <span className="ml-1 text-[10px] text-[#B45309]">({p.pendingCount} pending)</span>
                          )}
                        </td>
                        <td className="py-2 px-3 text-right tabular-data text-[#111827]">
                          {formatCurrency(p.totalExpense, activeCurrency, lang)}
                        </td>
                        <td className="py-2 px-3 text-right tabular-data text-[#15803D]">
                          {formatCurrency(p.totalIncome, activeCurrency, lang)}
                        </td>
                        <td className="py-2 px-3">
                          {p.isClosed ? (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[2px] bg-[#ECEEF2] text-[#111827] text-[10px] font-semibold">
                              <i className="fa-solid fa-lock text-[9px]" />
                              {t('periods.statusClosed')}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[2px] bg-[#F3F4F6] text-[#374151] text-[10px] font-semibold">
                              <i className="fa-solid fa-lock-open text-[9px] text-[#15803D]" />
                              {t('periods.statusOpen')}
                            </span>
                          )}
                        </td>
                        <td className="py-2 px-3 text-[#6B7280]">{p.closedByName || '-'}</td>
                        {canManage && (
                          <td className="py-2 px-3 text-right">
                            {p.isClosed ? (
                              <button
                                type="button"
                                onClick={() => handleReopenPeriod(p.period)}
                                className="px-2 py-1 text-[11px] font-medium rounded-[3px] border border-[#C4CBD4] bg-white hover:bg-[#ECEEF2] text-[#111827]"
                              >
                                {t('periods.reopenBtn')}
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => handleClosePeriod(p.period)}
                                className="px-2 py-1 text-[11px] font-medium rounded-[3px] border border-[#C4CBD4] bg-white hover:bg-[#ECEEF2] text-[#111827]"
                              >
                                {t('periods.closeBtn')}
                              </button>
                            )}
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* Tab 2: Kategori */}
        {activeSubTab === 'categories' && (
          <div className="bg-white border border-[#DFE3E8] rounded-[4px] overflow-hidden">
            <div className="px-4 py-2.5 border-b border-[#DFE3E8] bg-white flex items-center justify-between">
              <h2 className="text-xs font-semibold uppercase tracking-[0.04em] text-[#374151]">
                {t('settings.catListTitle')}
              </h2>
              <span className="text-xs text-[#6B7280] tabular-data">{t('breakdown.catCount', { count: categories.length })}</span>
            </div>

            {canManage && (
              <form
                onSubmit={handleAddCategory}
                className="px-4 py-3 bg-[#F7F8FA] border-b border-[#DFE3E8] flex flex-col sm:flex-row items-end gap-2.5"
              >
                <div className="flex-1 w-full">
                  <Input
                    label={t('settings.newCatName')}
                    placeholder="Operasional, Donasi, Perlengkapan..."
                    value={newCatName}
                    onChange={(e) => setNewCatName(e.target.value)}
                    required
                  />
                </div>
                <div className="w-full sm:w-36">
                  <label className="block text-[11px] font-semibold text-[#374151] uppercase tracking-[0.03em] mb-1">
                    {t('settings.catTypeLabel')}
                  </label>
                  <select
                    value={newCatType}
                    onChange={(e) => setNewCatType(e.target.value as 'EXPENSE' | 'INCOME')}
                    className="w-full input-base"
                  >
                    <option value="EXPENSE">{t('ledger.typeExpense')}</option>
                    <option value="INCOME">{t('ledger.typeIncome')}</option>
                  </select>
                </div>
                <Button type="submit" variant="primary" size="md" isLoading={isAddingCat} icon="fa-solid fa-plus">
                  {t('settings.addCatBtn')}
                </Button>
              </form>
            )}

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="h-8 bg-[#F7F8FA] border-b border-[#DFE3E8]">
                    <th className="px-3 w-12 text-center label-sm whitespace-nowrap">#</th>
                    <th className="px-3 label-sm whitespace-nowrap">{t('breakdown.colCategory')}</th>
                    <th className="px-3 label-sm whitespace-nowrap">{t('settings.catTypeLabel')}</th>
                    {canManage && <th className="px-3 text-right label-sm whitespace-nowrap">{t('ledger.colAction')}</th>}
                  </tr>
                </thead>
                <tbody>
                  {categories.length === 0 ? (
                    <tr>
                      <td colSpan={canManage ? 4 : 3} className="px-4 py-6 text-center text-xs text-[#6B7280]">
                        {t('settings.catEmpty')}
                      </td>
                    </tr>
                  ) : (
                    categories.map((c, idx) => {
                      const isEditingCat = editingCatId === c.id;
                      return (
                        <tr key={c.id} className="h-9 border-b border-[#ECEFF2] last:border-b-0 hover:bg-[#F7F8FA] transition-colors">
                          <td className="px-3 text-center tabular-data text-[#6B7280]">{idx + 1}</td>
                          <td className="px-3 font-medium text-[#111827]">
                            {isEditingCat ? (
                              <input
                                type="text"
                                className="h-7 px-2 w-full max-w-[220px] rounded-[3px] border border-[#C4CBD4] bg-white text-xs text-[#111827] focus:outline-none focus:border-[#1F2937]"
                                value={editCatName}
                                onChange={(e) => setEditCatName(e.target.value)}
                                maxLength={80}
                              />
                            ) : (
                              c.name
                            )}
                          </td>
                          <td className="px-3 text-[#6B7280] whitespace-nowrap">
                            {isEditingCat ? (
                              <select
                                value={editCatType}
                                onChange={(e) => setEditCatType(e.target.value as 'EXPENSE' | 'INCOME')}
                                className="h-7 px-2 rounded-[3px] border border-[#C4CBD4] bg-white text-xs text-[#111827]"
                              >
                                <option value="EXPENSE">{t('ledger.typeExpense')}</option>
                                <option value="INCOME">{t('ledger.typeIncome')}</option>
                              </select>
                            ) : (
                              c.type === 'INCOME' ? t('ledger.typeIncome') : t('ledger.typeExpense')
                            )}
                          </td>
                          {canManage && (
                            <td className="px-3 text-right whitespace-nowrap">
                              {isEditingCat ? (
                                <div className="inline-flex items-center gap-1">
                                  <button
                                    type="button"
                                    disabled={isSavingCat || !editCatName.trim()}
                                    onClick={() => handleUpdateCategory(c.id)}
                                    className="w-6 h-6 rounded-[3px] text-[#15803D] hover:bg-[#ECEEF2] inline-flex items-center justify-center disabled:opacity-40"
                                    title={t('common.save')}
                                  >
                                    <i className="fa-solid fa-check text-[11px]" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setEditingCatId(null)}
                                    className="w-6 h-6 rounded-[3px] text-[#6B7280] hover:text-[#111827] hover:bg-[#ECEEF2] inline-flex items-center justify-center"
                                    title={t('common.cancel')}
                                  >
                                    <i className="fa-solid fa-xmark text-[11px]" />
                                  </button>
                                </div>
                              ) : (
                                <div className="inline-flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingCatId(c.id);
                                      setEditCatName(c.name);
                                      setEditCatType((c.type as 'EXPENSE' | 'INCOME') || 'EXPENSE');
                                    }}
                                    className="w-6 h-6 rounded-[3px] text-[#9CA3AF] hover:text-[#111827] hover:bg-[#ECEEF2] inline-flex items-center justify-center"
                                    title={t('common.edit')}
                                  >
                                    <i className="fa-regular fa-pen-to-square text-[11px]" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteCategory(c)}
                                    className="w-6 h-6 rounded-[3px] text-[#9CA3AF] hover:text-[#111827] hover:bg-[#ECEEF2] inline-flex items-center justify-center"
                                    title={t('common.delete')}
                                  >
                                    <i className="fa-regular fa-trash-can text-[11px]" />
                                  </button>
                                </div>
                              )}
                            </td>
                          )}
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Tab 3: Satuan */}
        {activeSubTab === 'units' && (
          <div className="bg-white border border-[#DFE3E8] rounded-[4px] overflow-hidden">
            <div className="px-4 py-2.5 border-b border-[#DFE3E8] bg-white flex items-center justify-between">
              <h2 className="text-xs font-semibold uppercase tracking-[0.04em] text-[#374151]">
                {t('settings.unitListTitle')}
              </h2>
              <span className="text-xs text-[#6B7280] tabular-data">{units.length}</span>
            </div>

            {canManage && (
              <form
                onSubmit={handleAddUnit}
                className="px-4 py-3 bg-[#F7F8FA] border-b border-[#DFE3E8] flex items-end gap-2"
              >
                <div className="w-64">
                  <Input
                    label={t('settings.newUnitName')}
                    placeholder="Rim, Box..."
                    value={newUnitName}
                    onChange={(e) => setNewUnitName(e.target.value)}
                    required
                  />
                </div>
                <Button type="submit" variant="primary" size="md" icon="fa-solid fa-plus">
                  {t('common.add')}
                </Button>
              </form>
            )}

            <div className="p-4 flex flex-wrap gap-2">
              {units.map((u) => (
                <span
                  key={u}
                  className="px-3 py-1 bg-[#F7F8FA] border border-[#DFE3E8] text-[#111827] text-xs font-medium rounded-[3px]"
                >
                  {u}
                </span>
              ))}
            </div>
          </div>
        )}

        {/* Tab 4: Anggota */}
        {activeSubTab === 'members' && (
          <div className="bg-white border border-[#DFE3E8] rounded-[4px] overflow-hidden">
            <div className="px-4 py-2.5 border-b border-[#DFE3E8] bg-white flex items-center justify-between">
              <h2 className="text-xs font-semibold uppercase tracking-[0.04em] text-[#374151]">
                {t('settings.memberListTitle')}
              </h2>
              <span className="text-xs text-[#6B7280] tabular-data">{members.length}</span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="h-8 bg-[#F7F8FA] border-b border-[#DFE3E8]">
                    <th className="px-3 label-sm whitespace-nowrap">Nama</th>
                    <th className="px-3 label-sm whitespace-nowrap">Email</th>
                    <th className="px-3 label-sm whitespace-nowrap">{t('admin.colSysRole')}</th>
                    {canManage && <th className="px-3 text-right label-sm whitespace-nowrap">{t('ledger.colAction')}</th>}
                  </tr>
                </thead>
                <tbody>
                  {members.map((m) => (
                    <tr key={m.id} className="h-9 border-b border-[#ECEFF2] last:border-b-0 hover:bg-[#F7F8FA] transition-colors">
                      <td className="px-3 font-medium text-[#111827] whitespace-nowrap">
                        {m.name}
                      </td>
                      <td className="px-3 tabular-data text-[#4B5563] whitespace-nowrap">{m.email}</td>
                      <td className="px-3">
                        {canManage ? (
                          <select
                            value={m.groupRole}
                            onChange={(e) => handleUpdateRole(m.userId, e.target.value as any)}
                            className="h-7 px-2 rounded-[3px] border border-[#C4CBD4] bg-white text-xs text-[#111827] focus:outline-none focus:border-[#1F2937]"
                          >
                            <option value="GROUP_MANAGER">{t('role.GROUP_MANAGER')}</option>
                            <option value="EDITOR">{t('role.EDITOR')}</option>
                            <option value="VIEWER">{t('role.VIEWER')}</option>
                          </select>
                        ) : (
                          <span className="text-xs text-[#374151]">
                            {m.groupRole === 'GROUP_MANAGER'
                              ? t('role.GROUP_MANAGER')
                              : m.groupRole === 'EDITOR'
                              ? t('role.EDITOR')
                              : t('role.VIEWER')}
                          </span>
                        )}
                      </td>
                      {canManage && (
                        <td className="px-4 text-right">
                          <button
                            type="button"
                            onClick={() => handleRemoveMember(m.userId, m.name)}
                            className="w-6 h-6 rounded-[3px] text-[#9CA3AF] hover:text-[#111827] hover:bg-[#ECEEF2] inline-flex items-center justify-center transition-colors"
                            title="Keluarkan dari grup"
                          >
                            <i className="fa-regular fa-trash-can text-[11px]" />
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
        </SectionFade>
      </div>

      {/* Add Member Modal */}
      <Modal
        isOpen={isAddMemberOpen}
        onClose={() => setIsAddMemberOpen(false)}
        title="Tambah Anggota"
        maxWidth="sm"
      >
        <form onSubmit={handleAddMember} className="space-y-3">
          {memberError && (
            <div className="p-2.5 bg-[#F7F8FA] border border-[#DFE3E8] text-[#111827] rounded-[3px] text-xs flex items-center gap-2">
              <i className="fa-solid fa-triangle-exclamation text-[#B91C1C]" />
              <span>{memberError}</span>
            </div>
          )}

          <div>
            <label className="block text-[11px] font-semibold text-[#374151] uppercase tracking-[0.03em] mb-1">
              Pengguna <span className="text-[#C92A2A]">*</span>
            </label>
            <select
              className="w-full input-base"
              value={selectedUserId}
              onChange={(e) => setSelectedUserId(e.target.value)}
              required
            >
              <option value="">-- Pilih Pengguna Terdaftar --</option>
              {nonMembers.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name} ({u.email})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-[#374151] uppercase tracking-[0.03em] mb-1">
              Peran Grup <span className="text-[#C92A2A]">*</span>
            </label>
            <select
              className="w-full input-base"
              value={selectedGroupRole}
              onChange={(e) => setSelectedGroupRole(e.target.value as any)}
              required
            >
              <option value="GROUP_MANAGER">Pengelola (GROUP_MANAGER)</option>
              <option value="EDITOR">Editor (EDITOR)</option>
              <option value="VIEWER">Pengamat (VIEWER)</option>
            </select>
          </div>

          <div className="pt-2 border-t border-[#DFE3E8] flex justify-end gap-2">
            <Button type="button" variant="secondary" size="sm" onClick={() => setIsAddMemberOpen(false)}>
              Batal
            </Button>
            <Button type="submit" variant="primary" size="sm">
              Tambahkan
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        isOpen={!!editingAccount}
        onClose={() => !isSavingEditAcc && setEditingAccount(null)}
        title={t('accounts.editAccountTitle')}
        maxWidth="md"
      >
        {editingAccount && (
          <form onSubmit={handleSaveEditAccount} className="space-y-3">
            <Input
              label={t('accounts.colName')}
              value={editAccName}
              onChange={(e) => setEditAccName(e.target.value)}
              required
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-[#374151] uppercase tracking-[0.03em] mb-1">
                  {t('accounts.colType')}
                </label>
                <select
                  value={editAccType}
                  onChange={(e) => setEditAccType(e.target.value as any)}
                  className="w-full input-base"
                >
                  <option value="CASH">{t('accounts.typeCash')}</option>
                  <option value="BANK">{t('accounts.typeBank')}</option>
                  <option value="EWALLET">{t('accounts.typeEwallet')}</option>
                  <option value="PETTY_CASH">{t('accounts.typePettyCash')}</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-[#374151] uppercase tracking-[0.03em] mb-1">
                  {t('accounts.bankName')}
                </label>
                {!isAddingEditBank ? (
                  <select
                    value={editAccBank}
                    onChange={(e) => {
                      if (e.target.value === '__ADD_BANK__') {
                        setIsAddingEditBank(true);
                        setEditBankDraft('');
                      } else {
                        setEditAccBank(e.target.value);
                      }
                    }}
                    className="w-full input-base"
                  >
                    <option value="">{t('accounts.bankSelect')}</option>
                    {savedBanks.map((b) => (
                      <option key={b.id} value={b.name}>
                        {b.name}
                      </option>
                    ))}
                    {editAccBank && !savedBanks.some((b) => b.name === editAccBank) && (
                      <option value={editAccBank}>{editAccBank}</option>
                    )}
                    <option value="__ADD_BANK__">{t('accounts.bankCustomOption')}</option>
                  </select>
                ) : (
                  <div className="flex items-center gap-1">
                    <input
                      type="text"
                      placeholder={t('accounts.bankCustomPlaceholder')}
                      className="w-full input-base"
                      value={editBankDraft}
                      onChange={(e) => setEditBankDraft(e.target.value)}
                      autoFocus
                    />
                    <button
                      type="button"
                      disabled={isSavingBank || editBankDraft.trim().length < 2}
                      onClick={() => handleQuickCreateBank(editBankDraft, 'EDIT')}
                      className="px-2 h-8 bg-[#1F2937] text-white rounded-[3px] text-xs disabled:opacity-40"
                    >
                      <i className="fa-solid fa-check" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsAddingEditBank(false)}
                      className="px-2 h-8 border border-[#C4CBD4] text-[#4B5563] rounded-[3px] text-xs"
                    >
                      <i className="fa-solid fa-xmark" />
                    </button>
                  </div>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Input
                label={t('accounts.colNumber')}
                placeholder={t('accounts.numberPlaceholder')}
                value={editAccNumber}
                onChange={(e) => setEditAccNumber(e.target.value)}
              />

              <div>
                <label className="block text-[11px] font-semibold text-[#374151] uppercase tracking-[0.03em] mb-1">
                  {t('currency.label')}
                </label>
                <select
                  value={editAccCurrency}
                  onChange={(e) => setEditAccCurrency(e.target.value)}
                  className="w-full input-base"
                >
                  <option value="">{t('currency.followGroup', { code: activeCurrency })}</option>
                  {SUPPORTED_CURRENCIES.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.code} ({c.symbol})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="pt-2 border-t border-[#DFE3E8] flex justify-end gap-2">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={isSavingEditAcc}
                onClick={() => setEditingAccount(null)}
              >
                {t('common.cancel')}
              </Button>
              <Button type="submit" variant="primary" size="sm" isLoading={isSavingEditAcc}>
                {t('common.save')}
              </Button>
            </div>
          </form>
        )}
      </Modal>

      <TransactionModal
        isOpen={!!txModalInitial}
        onClose={() => setTxModalInitial(null)}
        onSubmit={handleQuickAccountTxSubmit}
        categories={categories}
        programs={programs}
        fundingSources={fundingSources}
        accounts={accounts}
        units={units}
        currency={activeCurrency}
        initialValues={txModalInitial || undefined}
        onCreateCategory={
          canManage
            ? async (catName: string, txType?: 'EXPENSE' | 'INCOME') => {
                const res = await api.post<{ success: boolean; category: GroupCategory }>(
                  `/api/groups/${group.id}/categories`,
                  { name: catName, type: txType || 'EXPENSE', budgetAllocation: 0 }
                );
                queryClient.invalidateQueries({ queryKey: ['group-categories', group.id] });
                return res.category || null;
              }
            : undefined
        }
        onCreateProgram={
          canManage
            ? async (progName: string) => {
                const res = await api.post<{ success: boolean; program: GroupProgram }>(
                  `/api/groups/${group.id}/programs`,
                  { name: progName, budgetAllocation: 0 }
                );
                queryClient.invalidateQueries({ queryKey: ['group-programs', group.id] });
                return res.program || null;
              }
            : undefined
        }
        onCreateFundingSource={
          canManage
            ? async (fundName: string) => {
                const res = await api.post<{ success: boolean; fundingSource: FundingSource }>(
                  `/api/groups/${group.id}/funding-sources`,
                  { name: fundName, sourceType: 'DONOR' }
                );
                queryClient.invalidateQueries({ queryKey: ['group-funding-sources', group.id] });
                return res.fundingSource || null;
              }
            : undefined
        }
      />
    </div>
  );
};
