import React, { useState, useMemo, useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../api/client.js';
import { Button } from '../ui/Button.js';
import { Input } from '../ui/Input.js';
import { Select } from '../ui/Select.js';
import { Modal } from '../ui/Modal.js';
import {
  SUPPORTED_CURRENCIES,
  formatCurrency,
  formatDateIndo,
  getCurrencyPlaceholder,
  getCurrencySymbol,
  parseCurrencyInput,
} from '../../utils/format.js';
import { formatAuditEntry } from '../../utils/auditFormat.js';
import { useTranslation } from '../../i18n/index.js';
import { SectionFade } from '../../utils/motion.js';
import type { User, FinancialGroup, AuditLogItem, CurrencyCode } from '../../types/index.js';
import { useAppStore } from '../../store/useAppStore.js';
import clsx from 'clsx';

export const AdminManagementView: React.FC = () => {
  const queryClient = useQueryClient();
  const { t, lang } = useTranslation();
  const {
    user: currentUser,
    activeGroup,
    setActiveGroup,
    setActiveTab,
    organizationName,
    setOrganizationName,
    loginAppearance,
    setLoginAppearance,
  } = useAppStore();
  const [activeAdminTab, setActiveAdminTab] = useState<'users' | 'groups' | 'audit' | 'web'>('users');
  const [adminSearch, setAdminSearch] = useState('');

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

  // Create User Modal State
  const [isCreateUserOpen, setIsCreateUserOpen] = useState(false);
  const [userName, setUserName] = useState('');
  const [userEmail, setUserEmail] = useState('');
  const [userPassword, setUserPassword] = useState('');
  const [showCreatePwd, setShowCreatePwd] = useState(false);
  const [userSystemRole, setUserSystemRole] = useState<'SUPER_ADMIN' | 'USER'>('USER');
  const [userFormError, setUserFormError] = useState<string | null>(null);

  // Edit / Password Reset Modal State
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [resetPassword, setResetPassword] = useState('');
  const [showResetPwd, setShowResetPwd] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  // Delete User Confirmation State
  const [deletingUser, setDeletingUser] = useState<User | null>(null);
  const [isDeletingUser, setIsDeletingUser] = useState(false);
  const [deleteUserError, setDeleteUserError] = useState<string | null>(null);

  // Create Financial Group Modal State
  const [isCreateGroupOpen, setIsCreateGroupOpen] = useState(false);
  const [createGroupType, setCreateGroupType] = useState<'MAIN' | 'SUB'>('MAIN');
  const [createParentId, setCreateParentId] = useState('');
  const [groupName, setGroupName] = useState('');
  const [groupSlug, setGroupSlug] = useState('');
  const [groupDesc, setGroupDesc] = useState('');
  const [groupCurrency, setGroupCurrency] = useState<CurrencyCode>('IDR');
  const [groupBudget, setGroupBudget] = useState(0);
  const [groupFormError, setGroupFormError] = useState<string | null>(null);

  // Edit Financial Group Modal State
  const [editingGroup, setEditingGroup] = useState<FinancialGroup | null>(null);
  const [editGroupName, setEditGroupName] = useState('');
  const [editGroupSlug, setEditGroupSlug] = useState('');
  const [editGroupDesc, setEditGroupDesc] = useState('');
  const [editGroupCurrency, setEditGroupCurrency] = useState<CurrencyCode>('IDR');
  const [editGroupBudget, setEditGroupBudget] = useState(0);
  const [editGroupIsArchived, setEditGroupIsArchived] = useState(0);
  const [editGroupError, setEditGroupError] = useState<string | null>(null);
  const [isSavingEditGroup, setIsSavingEditGroup] = useState(false);

  // Delete Financial Group Modal State
  const [deletingGroup, setDeletingGroup] = useState<FinancialGroup | null>(null);
  const [isDeletingGroup, setIsDeletingGroup] = useState(false);
  const [deleteGroupError, setDeleteGroupError] = useState<string | null>(null);

  // Fetch Users
  const { data: usersData, refetch: refetchUsers } = useQuery<{ success: boolean; users: User[] }>({
    queryKey: ['admin-users'],
    queryFn: () => api.get('/api/users'),
  });
  const users = usersData?.users || [];

  // Fetch Groups
  const { data: groupsData, isLoading: isLoadingGroups, refetch: refetchGroups } = useQuery<{
    success: boolean;
    groups: FinancialGroup[];
  }>({
    queryKey: ['admin-groups'],
    queryFn: () => api.get('/api/groups'),
  });
  const groups = groupsData?.groups || [];

  // Fetch System Audit Logs
  const { data: auditData, refetch: refetchAudit } = useQuery<{ success: boolean; logs: AuditLogItem[] }>({
    queryKey: ['admin-audit'],
    queryFn: () => api.get('/api/audit'),
    enabled: activeAdminTab === 'audit',
  });
  const auditLogs = auditData?.logs || [];

  // System Telemetry Metrics
  const activeUsersCount = users.filter((u) => u.isActive === 1).length;
  const superAdminCount = users.filter((u) => u.systemRole === 'SUPER_ADMIN').length;
  const activeGroupsCount = groups.filter((g) => g.isArchived !== 1).length;
  const archivedGroupsCount = groups.filter((g) => g.isArchived === 1).length;
  const totalGlobalTransactions = groups.reduce((sum, g) => sum + (g.transactionCount || 0), 0);
  const totalGlobalBudget = groups.reduce((sum, g) => sum + (g.budgetLimit || 0), 0);
  const distinctCurrencies = useMemo(
    () => Array.from(new Set(groups.map((g) => g.currency || 'IDR'))),
    [groups]
  );
  const isMixedCurrencies = distinctCurrencies.length > 1;
  const singleGlobalCurrency = distinctCurrencies[0] || 'IDR';

  const filteredUsers = useMemo(() => {
    const q = adminSearch.trim().toLowerCase();
    if (!q) return users;
    return users.filter(
      (u) => u.name.toLowerCase().includes(q) || u.email.toLowerCase().includes(q)
    );
  }, [users, adminSearch]);

  const mainGroups = useMemo(() => groups.filter((g) => g.groupType === 'MAIN'), [groups]);

  const filteredGroups = useMemo(() => {
    const q = adminSearch.trim().toLowerCase();
    const base = !q
      ? groups
      : groups.filter(
          (g) => g.name.toLowerCase().includes(q) || g.slug.toLowerCase().includes(q)
        );
    const mains = base.filter((g) => g.groupType === 'MAIN');
    const subs = base.filter((g) => g.groupType !== 'MAIN');
    const mainIds = new Set(mains.map((m) => m.id));
    const ordered: FinancialGroup[] = [];
    for (const m of mains) {
      ordered.push(m);
      for (const s of subs) {
        if (s.parentId === m.id) ordered.push(s);
      }
    }
    for (const s of subs) {
      if (!s.parentId || !mainIds.has(s.parentId)) ordered.push(s);
    }
    return ordered;
  }, [groups, adminSearch]);

  const filteredAuditLogs = useMemo(() => {
    const q = adminSearch.trim().toLowerCase();
    if (!q) return auditLogs;
    return auditLogs.filter((log) => {
      const entry = formatAuditEntry(log, lang);
      return (
        log.actorName.toLowerCase().includes(q) ||
        entry.label.toLowerCase().includes(q) ||
        entry.summary.toLowerCase().includes(q)
      );
    });
  }, [auditLogs, adminSearch, lang]);

  const handleRefreshActive = () => {
    if (activeAdminTab === 'users') refetchUsers();
    else if (activeAdminTab === 'groups') refetchGroups();
    else if (activeAdminTab === 'audit') refetchAudit();
    else {
      api
        .get<{ success: boolean; organizationName?: string }>('/api/settings/brand')
        .then((res) => {
          if (res?.organizationName !== undefined) setOrganizationName(res.organizationName);
        })
        .catch(() => {});
      api
        .get<{
          success: boolean;
          bgMode: 'default' | 'custom' | 'none';
          bgUrl: string | null;
          blur: number;
          overlay: number;
        }>('/api/settings/login-appearance')
        .then((res) => {
          if (res?.bgMode) {
            setLoginAppearance({
              bgMode: res.bgMode,
              bgUrl: res.bgUrl,
              blur: res.blur,
              overlay: res.overlay,
            });
          }
        })
        .catch(() => {});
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

  // Handle Create User
  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setUserFormError(null);
    if (
      userPassword.length < 8 ||
      !/[a-z]/.test(userPassword) ||
      !/[A-Z]/.test(userPassword) ||
      !/\d/.test(userPassword)
    ) {
      setUserFormError(t('admin.passwordHint'));
      return;
    }
    try {
      await api.post('/api/users', {
        name: userName.trim(),
        email: userEmail.trim(),
        password: userPassword,
        systemRole: userSystemRole,
      });
      setIsCreateUserOpen(false);
      setUserName('');
      setUserEmail('');
      setUserPassword('');
      setShowCreatePwd(false);
      queryClient.invalidateQueries({ queryKey: ['admin-users'] });
    } catch (err: any) {
      setUserFormError(err.message || 'Gagal membuat pengguna');
    }
  };

  // Handle Update User / Reset Password
  const handleSaveEditUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;
    setEditError(null);
    if (resetPassword.trim()) {
      if (
        resetPassword.length < 8 ||
        !/[a-z]/.test(resetPassword) ||
        !/[A-Z]/.test(resetPassword) ||
        !/\d/.test(resetPassword)
      ) {
        setEditError(t('admin.passwordHint'));
        return;
      }
    }
    try {
      const payload: Record<string, any> = {
        name: editingUser.name,
        email: editingUser.email,
        systemRole: editingUser.systemRole,
        isActive: editingUser.isActive,
      };
      if (resetPassword.trim()) {
        payload.password = resetPassword;
      }
      await api.patch(`/api/users/${editingUser.id}`, payload);
      setEditingUser(null);
      setResetPassword('');
      queryClient.invalidateQueries({ queryKey: ['admin-users'] });
    } catch (err: any) {
      setEditError(err.message || 'Gagal memperbarui pengguna');
    }
  };

  // Toggle User Active / Suspend
  const handleToggleUserActive = async (u: User) => {
    if (currentUser?.id === u.id && u.isActive === 1) {
      return;
    }
    const nextState = u.isActive === 1 ? 0 : 1;
    const actionLabel = nextState === 1 ? 'mengaktifkan kembali' : 'menonaktifkan (suspend)';
    if (!confirm(`Apakah Anda yakin ingin ${actionLabel} akun ${u.name}?`)) return;
    try {
      await api.patch(`/api/users/${u.id}`, { isActive: nextState });
      queryClient.invalidateQueries({ queryKey: ['admin-users'] });
    } catch (err: any) {
      alert(err.message || 'Gagal mengubah status akun');
    }
  };

  // Handle Delete User
  const handleConfirmDeleteUser = async () => {
    if (!deletingUser) return;
    setIsDeletingUser(true);
    setDeleteUserError(null);
    try {
      await api.delete(`/api/users/${deletingUser.id}`);
      setDeletingUser(null);
      queryClient.invalidateQueries({ queryKey: ['admin-users'] });
    } catch (err: any) {
      setDeleteUserError(err.message || 'Gagal menghapus pengguna');
    } finally {
      setIsDeletingUser(false);
    }
  };

  // Handle Create Group
  const handleCreateGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    setGroupFormError(null);
    if (createGroupType === 'SUB' && !createParentId) {
      setGroupFormError(t('group.selectParentGroup'));
      return;
    }
    try {
      await api.post('/api/groups', {
        name: groupName.trim(),
        slug: groupSlug.trim().toLowerCase(),
        description: groupDesc.trim(),
        groupType: createGroupType,
        parentId: createGroupType === 'SUB' ? createParentId : null,
        currency: groupCurrency,
        budgetLimit: groupBudget,
      });
      setIsCreateGroupOpen(false);
      setCreateGroupType('MAIN');
      setCreateParentId('');
      setGroupName('');
      setGroupSlug('');
      setGroupDesc('');
      setGroupCurrency('IDR');
      setGroupBudget(0);
      queryClient.invalidateQueries({ queryKey: ['admin-groups'] });
      queryClient.invalidateQueries({ queryKey: ['groups'] });
    } catch (err: any) {
      setGroupFormError(err.message || 'Gagal membuat grup keuangan');
    }
  };

  // Auto-generate slug from name
  const handleGroupNameChange = (val: string) => {
    setGroupName(val);
    const slugified = val
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    setGroupSlug(slugified);
  };

  // Open Edit Group
  const handleOpenEditGroup = (g: FinancialGroup) => {
    setEditingGroup(g);
    setEditGroupName(g.name);
    setEditGroupSlug(g.slug);
    setEditGroupDesc(g.description || '');
    setEditGroupCurrency((g.currency as CurrencyCode) || 'IDR');
    setEditGroupBudget(g.budgetLimit || 0);
    setEditGroupIsArchived(g.isArchived || 0);
    setEditGroupError(null);
  };

  // Save Edit Group
  const handleSaveEditGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingGroup) return;
    setIsSavingEditGroup(true);
    setEditGroupError(null);
    try {
      await api.patch(`/api/groups/${editingGroup.id}`, {
        name: editGroupName.trim(),
        slug: editGroupSlug.trim().toLowerCase(),
        description: editGroupDesc.trim(),
        currency: editGroupCurrency,
        budgetLimit: editGroupBudget,
        isArchived: editGroupIsArchived,
      });

      if (activeGroup?.id === editingGroup.id) {
        setActiveGroup({
          ...activeGroup,
          name: editGroupName.trim(),
          slug: editGroupSlug.trim().toLowerCase(),
          description: editGroupDesc.trim(),
          currency: editGroupCurrency,
          budgetLimit: editGroupBudget,
          isArchived: editGroupIsArchived,
        });
      }

      setEditingGroup(null);
      queryClient.invalidateQueries({ queryKey: ['admin-groups'] });
      queryClient.invalidateQueries({ queryKey: ['groups'] });
    } catch (err: any) {
      setEditGroupError(err.message || 'Gagal memperbarui grup keuangan');
    } finally {
      setIsSavingEditGroup(false);
    }
  };

  // Confirm Delete Group
  const handleConfirmDeleteGroup = async () => {
    if (!deletingGroup) return;
    setIsDeletingGroup(true);
    setDeleteGroupError(null);
    try {
      await api.delete(`/api/groups/${deletingGroup.id}`);
      if (activeGroup?.id === deletingGroup.id) {
        setActiveGroup(null);
      }
      setDeletingGroup(null);
      queryClient.invalidateQueries({ queryKey: ['admin-groups'] });
      queryClient.invalidateQueries({ queryKey: ['groups'] });
    } catch (err: any) {
      setDeleteGroupError(err.message || 'Gagal menghapus grup keuangan');
    } finally {
      setIsDeletingGroup(false);
    }
  };

  // Open Group Workspace directly
  const handleOpenGroupWorkspace = (g: FinancialGroup) => {
    setActiveGroup(g);
    setActiveTab('ledger');
  };

  return (
    <div className="flex flex-col">
      {/* Top Control & Sub-Tab Strip */}
      <div className="bg-[#F7F8FA] border-b border-[#DFE3E8] px-3 sm:px-4 py-2 flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex items-center bg-white p-0.5 rounded-[3px] border border-[#C4CBD4] text-xs max-w-full overflow-x-auto no-scrollbar">
          <button
            type="button"
            onClick={() => {
              setActiveAdminTab('users');
              setAdminSearch('');
            }}
            className={clsx(
              'px-2.5 py-1 rounded-[2px] font-medium transition-colors whitespace-nowrap',
              activeAdminTab === 'users'
                ? 'bg-[#1F2937] text-white'
                : 'text-[#4B5563] hover:text-[#111827] hover:bg-[#F7F8FA]'
            )}
          >
            {t('admin.tabUsers', { count: users.length })}
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveAdminTab('groups');
              setAdminSearch('');
            }}
            className={clsx(
              'px-2.5 py-1 rounded-[2px] font-medium transition-colors whitespace-nowrap',
              activeAdminTab === 'groups'
                ? 'bg-[#1F2937] text-white'
                : 'text-[#4B5563] hover:text-[#111827] hover:bg-[#F7F8FA]'
            )}
          >
            {t('admin.tabGroups', { count: groups.length })}
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveAdminTab('audit');
              setAdminSearch('');
            }}
            className={clsx(
              'px-2.5 py-1 rounded-[2px] font-medium transition-colors whitespace-nowrap',
              activeAdminTab === 'audit'
                ? 'bg-[#1F2937] text-white'
                : 'text-[#4B5563] hover:text-[#111827] hover:bg-[#F7F8FA]'
            )}
          >
            {t('admin.tabAudit')}
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveAdminTab('web');
              setAdminSearch('');
            }}
            className={clsx(
              'px-2.5 py-1 rounded-[2px] font-medium transition-colors whitespace-nowrap',
              activeAdminTab === 'web'
                ? 'bg-[#1F2937] text-white'
                : 'text-[#4B5563] hover:text-[#111827] hover:bg-[#F7F8FA]'
            )}
          >
            {t('admin.tabWebSettings')}
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          <Button
            variant="ghost"
            size="sm"
            onClick={handleRefreshActive}
            icon="fa-solid fa-arrows-rotate"
          >
            {t('common.refresh')}
          </Button>
          {activeAdminTab === 'users' && (
            <Button
              variant="primary"
              size="sm"
              onClick={() => {
                setUserFormError(null);
                setShowCreatePwd(false);
                setIsCreateUserOpen(true);
              }}
              icon="fa-solid fa-user-plus"
            >
              {t('admin.addUser')}
            </Button>
          )}
          {activeAdminTab === 'groups' && (
            <Button
              variant="primary"
              size="sm"
              onClick={() => {
                setCreateGroupType('MAIN');
                setCreateParentId(mainGroups[0]?.id || '');
                setGroupFormError(null);
                setIsCreateGroupOpen(true);
              }}
              icon="fa-solid fa-plus"
            >
              {t('admin.createGroup')}
            </Button>
          )}
        </div>
      </div>

      {/* Main Recessed Workspace Canvas */}
      <div className="bg-[#F4F5F7] p-3 sm:p-4 space-y-3 min-h-[calc(100vh-88px)]">
        {/* Row 1: 4-Column System Telemetry Tiles */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="bg-white border border-[#DFE3E8] rounded-[4px] px-4 py-3">
            <span className="label-sm">{t('admin.tileUsers')}</span>
            <div className="text-lg sm:text-xl font-semibold tabular-data text-[#111827] mt-1">
              {users.length}
            </div>
            <div className="text-[11px] text-[#6B7280] tabular-data mt-0.5">
              {activeUsersCount} {t('settings.active').toLowerCase()} &bull; {superAdminCount} {t('role.SUPER_ADMIN').toLowerCase()}
            </div>
          </div>

          <div className="bg-white border border-[#DFE3E8] rounded-[4px] px-4 py-3">
            <span className="label-sm">{t('admin.tileGroups')}</span>
            <div className="text-lg sm:text-xl font-semibold tabular-data text-[#111827] mt-1">
              {groups.length}
            </div>
            <div className="text-[11px] text-[#6B7280] tabular-data mt-0.5">
              {activeGroupsCount} {t('settings.active').toLowerCase()} &bull; {archivedGroupsCount} {t('settings.archived').toLowerCase()}
            </div>
          </div>

          <div className="bg-white border border-[#DFE3E8] rounded-[4px] px-4 py-3">
            <span className="label-sm">{t('admin.tileTxGlobal')}</span>
            <div className="text-lg sm:text-xl font-semibold tabular-data text-[#111827] mt-1">
              {totalGlobalTransactions}
            </div>
            <div className="text-[11px] text-[#6B7280] mt-0.5">
              {t('admin.panelGroups')}
            </div>
          </div>

          <div className="bg-white border border-[#DFE3E8] rounded-[4px] px-4 py-3">
            <span className="label-sm">{t('admin.tileBudget')}</span>
            <div className="text-lg sm:text-xl font-semibold tabular-data text-[#111827] mt-1">
              {isMixedCurrencies
                ? t('currency.mixedBudgets')
                : formatCurrency(totalGlobalBudget, singleGlobalCurrency, lang)}
            </div>
            <div className="text-[11px] text-[#6B7280] mt-0.5">
              {isMixedCurrencies ? distinctCurrencies.join(', ') : t('settings.tileBudget')}
            </div>
          </div>
        </div>

        {/* Row 2: Active Tab White Bordered Panel */}
        <div className="bg-white border border-[#DFE3E8] rounded-[4px] overflow-hidden">
          {/* Panel Header + Inline Filter */}
          <div className="px-4 py-2.5 border-b border-[#DFE3E8] bg-white flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-xs font-semibold uppercase tracking-[0.04em] text-[#374151]">
              {activeAdminTab === 'users'
                ? t('admin.panelUsers')
                : activeAdminTab === 'groups'
                ? t('admin.panelGroups')
                : activeAdminTab === 'audit'
                ? t('admin.panelAudit')
                : t('settings.webSettingsTitle')}
            </h2>

            {activeAdminTab !== 'web' && (
              <div className="relative w-full sm:w-64">
                <div className="absolute inset-y-0 left-0 pl-2.5 flex items-center pointer-events-none text-[#6B7280]">
                  <i className="fa-solid fa-magnifying-glass text-[10px]" />
                </div>
                <input
                  type="text"
                  placeholder={
                    activeAdminTab === 'users'
                      ? t('admin.searchUsers')
                      : activeAdminTab === 'groups'
                      ? t('admin.searchGroups')
                      : t('admin.searchAudit')
                  }
                  value={adminSearch}
                  onChange={(e) => setAdminSearch(e.target.value)}
                  className="w-full h-7 pl-7 pr-6 rounded-[3px] border border-[#C4CBD4] bg-[#F7F8FA] focus:bg-white text-xs text-[#111827] placeholder:text-[#9CA3AF] focus:outline-none focus:border-[#1F2937]"
                />
                {adminSearch && (
                  <button
                    type="button"
                    onClick={() => setAdminSearch('')}
                    className="absolute inset-y-0 right-0 pr-2 flex items-center text-[#9CA3AF] hover:text-[#111827]"
                    aria-label="Hapus filter"
                  >
                    <i className="fa-solid fa-xmark text-[10px]" />
                  </button>
                )}
              </div>
            )}
          </div>

          {/* 1. USERS TAB */}
          <SectionFade key={activeAdminTab}>
          {activeAdminTab === 'users' && (
            <div className="overflow-x-auto bg-white">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="h-8 bg-[#F7F8FA] border-b border-[#DFE3E8]">
                    <th className="px-3 label-sm whitespace-nowrap">{t('admin.colUserName')}</th>
                    <th className="px-3 label-sm whitespace-nowrap">Email</th>
                    <th className="px-3 label-sm whitespace-nowrap">{t('admin.colSysRole')}</th>
                    <th className="px-3 label-sm whitespace-nowrap">{t('ledger.colStatus')}</th>
                    <th className="px-3 label-sm whitespace-nowrap">{t('admin.colGroups')}</th>
                    <th className="px-3 text-right label-sm whitespace-nowrap">{t('ledger.colAction')}</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredUsers.map((u) => (
                    <tr key={u.id} className="h-9 border-b border-[#ECEFF2] last:border-b-0 hover:bg-[#F7F8FA] transition-colors">
                      <td className="px-3 font-medium text-[#111827] whitespace-nowrap">
                        {u.name}
                      </td>
                      <td className="px-3 tabular-data text-[#4B5563] whitespace-nowrap">{u.email}</td>
                      <td className="px-3 text-xs text-[#374151] whitespace-nowrap">
                        {u.systemRole === 'SUPER_ADMIN' ? t('role.SUPER_ADMIN') : t('role.USER')}
                      </td>
                      <td className="px-3 whitespace-nowrap">
                        <span className="inline-flex items-center gap-1.5 text-xs text-[#374151]">
                          <span
                            className={clsx(
                              'w-1.5 h-1.5 rounded-full shrink-0',
                              u.isActive === 1 ? 'bg-[#15803D]' : 'bg-[#9CA3AF]'
                            )}
                          />
                          <span>{u.isActive === 1 ? t('settings.active') : 'Nonaktif'}</span>
                        </span>
                      </td>
                      <td className="px-3">
                        <div className="flex flex-wrap gap-1">
                          {u.groups && u.groups.length > 0 ? (
                            u.groups.map((g) => {
                              const roleIndo =
                                g.groupRole === 'GROUP_MANAGER'
                                  ? t('role.GROUP_MANAGER')
                                  : g.groupRole === 'EDITOR'
                                  ? t('role.EDITOR')
                                  : t('role.VIEWER');
                              return (
                                <span
                                  key={g.groupId}
                                  className="text-[11px] bg-[#F7F8FA] border border-[#DFE3E8] text-[#374151] px-1.5 py-0.5 rounded-[3px]"
                                >
                                  {g.groupName} ({roleIndo})
                                </span>
                              );
                            })
                          ) : (
                            <span className="text-[11px] text-[#9CA3AF] italic">-</span>
                          )}
                        </div>
                      </td>
                      <td className="px-3 text-right whitespace-nowrap">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              setEditError(null);
                              setResetPassword('');
                              setShowResetPwd(false);
                              setEditingUser(u);
                            }}
                            className="px-2 py-1 text-[11px] text-[#1F2937] hover:bg-[#ECEEF2] rounded-[3px] border border-[#C4CBD4] font-medium"
                          >
                            {t('admin.editReset')}
                          </button>
                          {currentUser?.id !== u.id && (
                            <>
                              <button
                                type="button"
                                onClick={() => handleToggleUserActive(u)}
                                className="px-2 py-1 text-[11px] text-[#374151] hover:text-[#111827] hover:bg-[#ECEEF2] rounded-[3px] border border-[#C4CBD4] font-medium"
                              >
                                {u.isActive === 1 ? t('admin.deactivate') : t('admin.activate')}
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setDeleteUserError(null);
                                  setDeletingUser(u);
                                }}
                                className="px-2 py-1 text-[11px] text-[#374151] hover:text-[#111827] hover:bg-[#ECEEF2] rounded-[3px] border border-[#C4CBD4] font-medium"
                              >
                                {t('common.delete')}
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                  {filteredUsers.length === 0 && (
                    <tr>
                      <td colSpan={6} className="py-10 text-center text-xs text-[#6B7280]">
                        Tidak ada pengguna yang cocok.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}

          {/* 2. FINANCIAL GROUPS TAB */}
          {activeAdminTab === 'groups' && (
            <div className="overflow-x-auto bg-white">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="h-8 bg-[#F7F8FA] border-b border-[#DFE3E8]">
                    <th className="px-3 label-sm whitespace-nowrap">{t('admin.colGroupName')}</th>
                    <th className="px-3 label-sm whitespace-nowrap">{t('admin.colCode')}</th>
                    <th className="px-3 text-right label-sm whitespace-nowrap">{t('settings.tileBudget')}</th>
                    <th className="px-3 text-right label-sm whitespace-nowrap">{t('admin.colMembers')}</th>
                    <th className="px-3 text-right label-sm whitespace-nowrap">{t('breakdown.colTx')}</th>
                    <th className="px-3 label-sm whitespace-nowrap">{t('ledger.colStatus')}</th>
                    <th className="px-3 text-right label-sm whitespace-nowrap">{t('ledger.colAction')}</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredGroups.map((g) => {
                    const isMain = g.groupType === 'MAIN';
                    const isSub = g.groupType === 'SUB' && Boolean(g.parentId);
                    return (
                    <tr key={g.id} className="h-9 border-b border-[#ECEFF2] last:border-b-0 hover:bg-[#F7F8FA] transition-colors">
                      <td className={clsx('px-3 font-medium text-[#111827] whitespace-nowrap', isSub && 'pl-7')}>
                        <div className="inline-flex items-center gap-1.5">
                          {isSub && <span className="text-[#9CA3AF] text-[10px]">└</span>}
                          <span>{g.name}</span>
                          <span
                            className={clsx(
                              'px-1.5 py-0.5 rounded-[2px] text-[9px] font-semibold uppercase tracking-wide',
                              isMain
                                ? 'bg-[#1F2937] text-white'
                                : 'bg-[#ECEEF2] text-[#4B5563]'
                            )}
                          >
                            {isMain ? t('group.typeMain') : t('group.typeSub')}
                          </span>
                        </div>
                      </td>
                      <td className="px-3 tabular-data text-[#6B7280] whitespace-nowrap">{g.slug}</td>
                      <td className="px-3 text-right tabular-data font-medium text-[#111827] whitespace-nowrap">
                        {formatCurrency(g.budgetLimit, g.currency || 'IDR', lang)}
                        <span className="ml-1.5 text-[10px] text-[#6B7280] font-normal">
                          {g.currency || 'IDR'}
                        </span>
                      </td>
                      <td className="px-3 text-right tabular-data text-[#374151]">
                        {g.memberCount || 0}
                      </td>
                      <td className="px-3 text-right tabular-data text-[#374151]">
                        {g.transactionCount || 0}
                      </td>
                      <td className="px-3 whitespace-nowrap">
                        <span className="inline-flex items-center gap-1.5 text-xs">
                          <span
                            className={clsx(
                              'w-1.5 h-1.5 rounded-full shrink-0',
                              g.isArchived === 1 ? 'bg-[#D97706]' : 'bg-[#15803D]'
                            )}
                          />
                          <span className={g.isArchived === 1 ? 'text-[#B45309]' : 'text-[#374151]'}>
                            {g.isArchived === 1 ? t('settings.archived') : t('settings.active')}
                          </span>
                        </span>
                      </td>
                      <td className="px-3 text-right whitespace-nowrap">
                        <div className="flex items-center justify-end gap-1">
                          {isMain && (
                            <button
                              type="button"
                              onClick={() => {
                                setCreateGroupType('SUB');
                                setCreateParentId(g.id);
                                setGroupCurrency((g.currency as CurrencyCode) || 'IDR');
                                setGroupFormError(null);
                                setIsCreateGroupOpen(true);
                              }}
                              className="px-2 py-1 text-[11px] text-[#1F2937] hover:bg-[#ECEEF2] rounded-[3px] border border-[#C4CBD4] font-medium inline-flex items-center gap-1"
                            >
                              <i className="fa-solid fa-plus text-[9px]" />
                              <span>{t('group.typeSub')}</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleOpenGroupWorkspace(g)}
                            className="px-2 py-1 text-[11px] text-white bg-[#1F2937] hover:bg-[#111827] rounded-[3px] font-medium inline-flex items-center gap-1"
                          >
                            <i className="fa-solid fa-arrow-up-right-from-square text-[9px]" />
                            <span>{t('admin.open')}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleOpenEditGroup(g)}
                            className="px-2 py-1 text-[11px] text-[#374151] hover:bg-[#ECEEF2] rounded-[3px] border border-[#C4CBD4] font-medium"
                          >
                            {t('common.edit')}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setDeleteGroupError(null);
                              setDeletingGroup(g);
                            }}
                            className="px-2 py-1 text-[11px] text-[#374151] hover:text-[#111827] hover:bg-[#ECEEF2] rounded-[3px] border border-[#C4CBD4] font-medium"
                          >
                            {t('common.delete')}
                          </button>
                        </div>
                      </td>
                    </tr>
                    );
                  })}
                  {filteredGroups.length === 0 && !isLoadingGroups && (
                    <tr>
                      <td colSpan={7} className="py-12 text-center text-[#6B7280] text-xs">
                        Belum ada grup keuangan yang cocok.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}

          {/* 3. AUDIT TAB */}
          {activeAdminTab === 'audit' && (
            <div className="overflow-x-auto bg-white">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="h-8 bg-[#F7F8FA] border-b border-[#DFE3E8]">
                    <th className="px-3 label-sm whitespace-nowrap">{t('admin.colTime')}</th>
                    <th className="px-3 label-sm whitespace-nowrap">{t('admin.colActor')}</th>
                    <th className="px-3 label-sm whitespace-nowrap">{t('admin.colActivity')}</th>
                    <th className="px-3 label-sm whitespace-nowrap">{t('admin.colDetail')}</th>
                    <th className="px-3 label-sm whitespace-nowrap">IP Address</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredAuditLogs.map((log) => {
                    const entry = formatAuditEntry(log, lang);
                    return (
                      <tr key={log.id} className="h-9 border-b border-[#ECEFF2] last:border-b-0 hover:bg-[#F7F8FA] transition-colors">
                        <td className="px-3 tabular-data text-[#6B7280] whitespace-nowrap">
                          {formatDateIndo(log.createdAt, lang)}{' '}
                          {new Date(log.createdAt).toLocaleTimeString(lang === 'en' ? 'en-US' : 'id-ID')}
                        </td>
                        <td className="px-3 font-medium text-[#111827] whitespace-nowrap">
                          {log.actorName}
                        </td>
                        <td className="px-3 whitespace-nowrap">
                          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#111827]">
                            <span className={clsx('w-1.5 h-1.5 rounded-full shrink-0', entry.dot)} />
                            <span>{entry.label}</span>
                          </span>
                        </td>
                        <td className="px-3 text-[#374151] text-xs max-w-md truncate" title={entry.summary}>
                          {entry.summary}
                        </td>
                        <td className="px-3 text-[#6B7280] tabular-data text-[11px] whitespace-nowrap">
                          {log.ipAddress || '-'}
                        </td>
                      </tr>
                    );
                  })}
                  {filteredAuditLogs.length === 0 && (
                    <tr>
                      <td colSpan={5} className="py-10 text-center text-xs text-[#6B7280]">
                        Belum ada log audit yang cocok.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}

          {/* 4. WEB & LOGIN SETTINGS TAB */}
          {activeAdminTab === 'web' && (
            <div className="p-4 max-w-2xl space-y-5">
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
                />
                <div className="flex justify-end">
                  <Button type="submit" variant="secondary" size="sm" isLoading={isSavingOrg}>
                    {t('common.save')}
                  </Button>
                </div>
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
                        onClick={() => setBgModeDraft(opt.id)}
                        className={clsx(
                          'h-7 rounded-[2px] text-xs font-medium transition-colors',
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
                        onChange={(e) => setBgOverlayDraft(Number(e.target.value))}
                        className="w-full accent-[#1F2937] cursor-pointer"
                      />
                    </div>
                  </div>
                )}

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
              </form>
            </div>
          )}
          </SectionFade>
        </div>
      </div>

      {/* Create User Modal */}
      <Modal
        isOpen={isCreateUserOpen}
        onClose={() => setIsCreateUserOpen(false)}
        title="Tambah Akun Pengguna Baru"
        maxWidth="sm"
      >
        <form onSubmit={handleCreateUser} className="space-y-3">
          {userFormError && (
            <div className="p-2.5 bg-[#F7F8FA] border border-[#DFE3E8] text-[#111827] rounded-[3px] text-xs flex items-center gap-2">
              <i className="fa-solid fa-triangle-exclamation text-[#B91C1C]" />
              <span>{userFormError}</span>
            </div>
          )}

          <Input
            label="Nama Lengkap"
            placeholder="Contoh: Rahmat Santoso"
            value={userName}
            onChange={(e) => setUserName(e.target.value)}
            required
          />

          <Input
            label="Alamat Email"
            type="email"
            placeholder="nama@instansi.org"
            value={userEmail}
            onChange={(e) => setUserEmail(e.target.value)}
            required
          />

          <div>
            <label
              htmlFor="create-user-password"
              className="block text-[11px] font-semibold text-[#374151] uppercase tracking-[0.03em] mb-1"
            >
              Kata Sandi Awal <span className="text-[#C92A2A]">*</span>
            </label>
            <div className="relative">
              <input
                id="create-user-password"
                type={showCreatePwd ? 'text' : 'password'}
                placeholder="Minimal 8 karakter"
                value={userPassword}
                onChange={(e) => setUserPassword(e.target.value)}
                required
                className="w-full input-base pr-9"
              />
              <button
                type="button"
                onClick={() => setShowCreatePwd((v) => !v)}
                aria-label={showCreatePwd ? t('auth.hidePassword') : t('auth.showPassword')}
                className="absolute inset-y-0 right-0 px-2.5 flex items-center text-[#6B7280] hover:text-[#111827]"
              >
                <i className={clsx('fa-regular text-xs', showCreatePwd ? 'fa-eye-slash' : 'fa-eye')} />
              </button>
            </div>
            <p className="mt-1 text-[11px] text-[#6B7280]">{t('admin.passwordHint')}</p>
          </div>

          <Select
            label="Peran Sistem"
            value={userSystemRole}
            onChange={(e) => setUserSystemRole(e.target.value as any)}
            required
          >
            <option value="USER">Pengguna Biasa (USER)</option>
            <option value="SUPER_ADMIN">Admin Utama (SUPER_ADMIN)</option>
          </Select>

          <div className="pt-2 border-t border-[#DFE3E8] flex justify-end gap-2">
            <Button type="button" variant="secondary" size="sm" onClick={() => setIsCreateUserOpen(false)}>
              Batal
            </Button>
            <Button type="submit" variant="primary" size="sm">
              Buat Pengguna
            </Button>
          </div>
        </form>
      </Modal>

      {/* Edit User / Reset Password Modal */}
      <Modal
        isOpen={!!editingUser}
        onClose={() => setEditingUser(null)}
        title="Ubah Pengguna"
        maxWidth="sm"
      >
        {editingUser && (
          <form onSubmit={handleSaveEditUser} className="space-y-3">
            {editError && (
              <div className="p-2.5 bg-[#F7F8FA] border border-[#DFE3E8] text-[#111827] rounded-[3px] text-xs flex items-center gap-2">
                <i className="fa-solid fa-triangle-exclamation text-[#B91C1C]" />
                <span>{editError}</span>
              </div>
            )}

            <Input
              label="Nama Lengkap"
              value={editingUser.name}
              onChange={(e) => setEditingUser({ ...editingUser, name: e.target.value })}
              required
            />

            <Input
              label="Alamat Email"
              type="email"
              value={editingUser.email}
              onChange={(e) => setEditingUser({ ...editingUser, email: e.target.value })}
              required
            />

            <Select
              label="Peran Sistem"
              value={editingUser.systemRole}
              onChange={(e) => setEditingUser({ ...editingUser, systemRole: e.target.value as any })}
              disabled={editingUser.id === currentUser?.id}
              required
            >
              <option value="USER">Pengguna Biasa (USER)</option>
              <option value="SUPER_ADMIN">Admin Utama (SUPER_ADMIN)</option>
            </Select>

            <div>
              <label
                htmlFor="edit-user-password"
                className="block text-[11px] font-semibold text-[#374151] uppercase tracking-[0.03em] mb-1"
              >
                Reset Kata Sandi (Opsional)
              </label>
              <div className="relative">
                <input
                  id="edit-user-password"
                  type={showResetPwd ? 'text' : 'password'}
                  placeholder="Kosongkan jika tidak diubah"
                  value={resetPassword}
                  onChange={(e) => setResetPassword(e.target.value)}
                  className="w-full input-base pr-9"
                />
                <button
                  type="button"
                  onClick={() => setShowResetPwd((v) => !v)}
                  aria-label={showResetPwd ? t('auth.hidePassword') : t('auth.showPassword')}
                  className="absolute inset-y-0 right-0 px-2.5 flex items-center text-[#6B7280] hover:text-[#111827]"
                >
                  <i className={clsx('fa-regular text-xs', showResetPwd ? 'fa-eye-slash' : 'fa-eye')} />
                </button>
              </div>
              <p className="mt-1 text-[11px] text-[#6B7280]">{t('admin.passwordHint')}</p>
            </div>

            <div className="pt-2 border-t border-[#DFE3E8] flex justify-end gap-2">
              <Button type="button" variant="secondary" size="sm" onClick={() => setEditingUser(null)}>
                Batal
              </Button>
              <Button type="submit" variant="primary" size="sm">
                Simpan Perubahan
              </Button>
            </div>
          </form>
        )}
      </Modal>

      {/* Create Financial Group Modal */}
      <Modal
        isOpen={isCreateGroupOpen}
        onClose={() => setIsCreateGroupOpen(false)}
        title="Buat Grup Keuangan"
        maxWidth="sm"
      >
        <form onSubmit={handleCreateGroup} className="space-y-3">
          {groupFormError && (
            <div className="p-2.5 bg-[#F7F8FA] border border-[#DFE3E8] text-[#111827] rounded-[3px] text-xs flex items-center gap-2">
              <i className="fa-solid fa-triangle-exclamation text-[#B91C1C]" />
              <span>{groupFormError}</span>
            </div>
          )}

          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => setCreateGroupType('MAIN')}
              className={clsx(
                'h-8 px-2 text-xs font-medium rounded-[3px] border transition-colors',
                createGroupType === 'MAIN'
                  ? 'bg-[#1F2937] border-[#1F2937] text-white font-semibold'
                  : 'bg-white border-[#C4CBD4] text-[#4B5563] hover:bg-[#F7F8FA]'
              )}
            >
              {t('group.typeMain')}
            </button>
            <button
              type="button"
              onClick={() => {
                setCreateGroupType('SUB');
                if (!createParentId && mainGroups[0]) {
                  setCreateParentId(mainGroups[0].id);
                  setGroupCurrency((mainGroups[0].currency as CurrencyCode) || 'IDR');
                }
              }}
              disabled={mainGroups.length === 0}
              className={clsx(
                'h-8 px-2 text-xs font-medium rounded-[3px] border transition-colors disabled:opacity-40',
                createGroupType === 'SUB'
                  ? 'bg-[#1F2937] border-[#1F2937] text-white font-semibold'
                  : 'bg-white border-[#C4CBD4] text-[#4B5563] hover:bg-[#F7F8FA]'
              )}
            >
              {t('group.typeSub')}
            </button>
          </div>

          {createGroupType === 'SUB' && (
            <Select
              label={t('group.parentGroup')}
              value={createParentId}
              onChange={(e) => {
                setCreateParentId(e.target.value);
                const parent = mainGroups.find((m) => m.id === e.target.value);
                if (parent?.currency) setGroupCurrency(parent.currency as CurrencyCode);
              }}
              required
            >
              <option value="">{t('group.selectParentGroup')}</option>
              {mainGroups.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name} ({m.currency || 'IDR'})
                </option>
              ))}
            </Select>
          )}

          <Input
            label="Nama Grup Keuangan"
            placeholder="Contoh: Operasional 2026"
            value={groupName}
            onChange={(e) => handleGroupNameChange(e.target.value)}
            required
          />

          <Input
            label="Kode Grup"
            placeholder="operasional-2026"
            value={groupSlug}
            onChange={(e) => setGroupSlug(e.target.value.toLowerCase())}
            required
          />

          <div>
            <label className="block text-[11px] font-semibold text-[#374151] uppercase tracking-[0.03em] mb-1">
              Deskripsi Singkat (Opsional)
            </label>
            <textarea
              rows={2}
              className="w-full p-2 text-xs rounded-[3px] border border-[#C4CBD4] bg-white text-[#111827] focus:outline-none focus:border-[#1F2937]"
              placeholder="Keterangan anggaran..."
              value={groupDesc}
              onChange={(e) => setGroupDesc(e.target.value)}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Select
              label={t('currency.defaultGroupLabel')}
              value={groupCurrency}
              disabled={createGroupType === 'SUB'}
              onChange={(e) => setGroupCurrency(e.target.value as CurrencyCode)}
            >
              {SUPPORTED_CURRENCIES.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.code} &mdash; {lang === 'en' ? c.nameEn : c.nameId}
                </option>
              ))}
            </Select>

            <div>
              <label className="block text-[11px] font-semibold text-[#374151] uppercase tracking-[0.03em] mb-1">
                {t('settings.tileBudget')} ({getCurrencySymbol(groupCurrency)})
              </label>
              <input
                type="text"
                className="w-full input-base tabular-data font-semibold text-[#111827]"
                placeholder={getCurrencyPlaceholder(groupCurrency)}
                value={groupBudget ? formatCurrency(groupBudget, groupCurrency, lang) : ''}
                onChange={(e) => setGroupBudget(parseCurrencyInput(e.target.value, groupCurrency))}
              />
            </div>
          </div>

          <div className="pt-2 border-t border-[#DFE3E8] flex justify-end gap-2">
            <Button type="button" variant="secondary" size="sm" onClick={() => setIsCreateGroupOpen(false)}>
              Batal
            </Button>
            <Button type="submit" variant="primary" size="sm">
              Buat Grup
            </Button>
          </div>
        </form>
      </Modal>

      {/* Delete User Confirmation Modal */}
      <Modal
        isOpen={!!deletingUser}
        onClose={() => !isDeletingUser && setDeletingUser(null)}
        title="Konfirmasi Hapus Pengguna"
        maxWidth="sm"
      >
        {deletingUser && (
          <div className="space-y-3">
            {deleteUserError && (
              <div className="p-2.5 bg-[#F7F8FA] border border-[#DFE3E8] text-[#111827] rounded-[3px] text-xs flex items-center gap-2">
                <i className="fa-solid fa-triangle-exclamation text-[#B91C1C]" />
                <span>{deleteUserError}</span>
              </div>
            )}

            <p className="text-xs text-[#374151] leading-relaxed">
              Apakah Anda yakin ingin menghapus akun{' '}
              <strong className="text-[#111827] font-semibold">{deletingUser.name}</strong> ({deletingUser.email})?
            </p>

            <div className="p-2.5 bg-[#F7F8FA] border border-[#DFE3E8] rounded-[3px] text-[11px] text-[#111827] leading-normal">
              <i className="fa-solid fa-triangle-exclamation text-[#B91C1C] mr-1.5" />
              Tindakan ini permanen. Seluruh sesi dan keanggotaan pengguna akan dicabut.
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#DFE3E8]">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={isDeletingUser}
                onClick={() => setDeletingUser(null)}
              >
                Batal
              </Button>
              <Button
                type="button"
                variant="danger"
                size="sm"
                isLoading={isDeletingUser}
                onClick={handleConfirmDeleteUser}
                icon="fa-solid fa-trash-can"
              >
                Hapus Pengguna
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Edit Financial Group Modal */}
      <Modal
        isOpen={!!editingGroup}
        onClose={() => !isSavingEditGroup && setEditingGroup(null)}
        title="Ubah Grup Keuangan"
        maxWidth="sm"
      >
        {editingGroup && (
          <form onSubmit={handleSaveEditGroup} className="space-y-3">
            {editGroupError && (
              <div className="p-2.5 bg-[#F7F8FA] border border-[#DFE3E8] text-[#111827] rounded-[3px] text-xs flex items-center gap-2">
                <i className="fa-solid fa-triangle-exclamation text-[#B91C1C]" />
                <span>{editGroupError}</span>
              </div>
            )}

            <Input
              label="Nama Grup Keuangan"
              value={editGroupName}
              onChange={(e) => setEditGroupName(e.target.value)}
              required
            />

            <Input
              label="Kode Grup"
              value={editGroupSlug}
              onChange={(e) => setEditGroupSlug(e.target.value.toLowerCase())}
              required
            />

            <div>
              <label className="block text-[11px] font-semibold text-[#374151] uppercase tracking-[0.03em] mb-1">
                Deskripsi Singkat
              </label>
              <textarea
                rows={2}
                className="w-full p-2 text-xs rounded-[3px] border border-[#C4CBD4] bg-white text-[#111827] focus:outline-none focus:border-[#1F2937]"
                value={editGroupDesc}
                onChange={(e) => setEditGroupDesc(e.target.value)}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Select
                label={t('currency.defaultGroupLabel')}
                value={editGroupCurrency}
                onChange={(e) => setEditGroupCurrency(e.target.value as CurrencyCode)}
              >
                {SUPPORTED_CURRENCIES.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.code} &mdash; {lang === 'en' ? c.nameEn : c.nameId}
                  </option>
                ))}
              </Select>

              <div>
                <label className="block text-[11px] font-semibold text-[#374151] uppercase tracking-[0.03em] mb-1">
                  {t('settings.tileBudget')} ({getCurrencySymbol(editGroupCurrency)})
                </label>
                <input
                  type="text"
                  className="w-full input-base tabular-data font-semibold text-[#111827]"
                  value={editGroupBudget ? formatCurrency(editGroupBudget, editGroupCurrency, lang) : ''}
                  onChange={(e) => setEditGroupBudget(parseCurrencyInput(e.target.value, editGroupCurrency))}
                />
              </div>
            </div>

            <Select
              label="Status Arsip"
              value={String(editGroupIsArchived)}
              onChange={(e) => setEditGroupIsArchived(Number(e.target.value))}
            >
              <option value="0">Aktif (Operasional)</option>
              <option value="1">Diarsipkan (Tutup Buku)</option>
            </Select>

            <div className="pt-2 border-t border-[#DFE3E8] flex justify-end gap-2">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={isSavingEditGroup}
                onClick={() => setEditingGroup(null)}
              >
                Batal
              </Button>
              <Button type="submit" variant="primary" size="sm" isLoading={isSavingEditGroup}>
                Simpan Perubahan
              </Button>
            </div>
          </form>
        )}
      </Modal>

      {/* Delete Financial Group Confirmation Modal */}
      <Modal
        isOpen={!!deletingGroup}
        onClose={() => !isDeletingGroup && setDeletingGroup(null)}
        title="Konfirmasi Hapus Grup Keuangan"
        maxWidth="sm"
      >
        {deletingGroup && (
          <div className="space-y-3">
            {deleteGroupError && (
              <div className="p-2.5 bg-[#F7F8FA] border border-[#DFE3E8] text-[#111827] rounded-[3px] text-xs flex items-center gap-2">
                <i className="fa-solid fa-triangle-exclamation text-[#B91C1C]" />
                <span>{deleteGroupError}</span>
              </div>
            )}

            <p className="text-xs text-[#374151] leading-relaxed">
              Apakah Anda yakin ingin menghapus grup keuangan{' '}
              <strong className="text-[#111827] font-semibold">{deletingGroup.name}</strong> (slug: {deletingGroup.slug})?
            </p>

            <div className="p-2.5 bg-[#F7F8FA] border border-[#DFE3E8] rounded-[3px] text-[11px] text-[#111827] leading-normal space-y-1">
              <div className="font-semibold flex items-center gap-1.5">
                <i className="fa-solid fa-triangle-exclamation text-[#B91C1C]" />
                Peringatan: Tindakan ini permanen!
              </div>
              <p>
                Menghapus grup ini akan menghapus seluruh <strong>{deletingGroup.transactionCount || 0} transaksi</strong>, kategori, lampiran nota, dan keanggotaan grup.
              </p>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#DFE3E8]">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={isDeletingGroup}
                onClick={() => setDeletingGroup(null)}
              >
                Batal
              </Button>
              <Button
                type="button"
                variant="danger"
                size="sm"
                isLoading={isDeletingGroup}
                onClick={handleConfirmDeleteGroup}
                icon="fa-solid fa-trash-can"
              >
                Hapus Grup Permanen
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};
