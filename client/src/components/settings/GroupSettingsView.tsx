import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../api/client.js';
import { Button } from '../ui/Button.js';
import { Input } from '../ui/Input.js';
import { Modal } from '../ui/Modal.js';
import { formatRupiah, parseRupiahInput } from '../../utils/format.js';
import type { FinancialGroup, GroupMember, GroupCategory, User } from '../../types/index.js';
import clsx from 'clsx';

export interface GroupSettingsViewProps {
  group: FinancialGroup;
  canManage: boolean;
}

type SettingsTab = 'general' | 'categories' | 'units' | 'members';

export const GroupSettingsView: React.FC<GroupSettingsViewProps> = ({ group, canManage }) => {
  const queryClient = useQueryClient();
  const [activeSubTab, setActiveSubTab] = useState<SettingsTab>('general');

  // Group Details Form State
  const [name, setName] = useState(group.name);
  const [description, setDescription] = useState(group.description || '');
  const [budgetLimit, setBudgetLimit] = useState(group.budgetLimit);
  const [isSavingGroup, setIsSavingGroup] = useState(false);
  const [groupSaveMsg, setGroupSaveMsg] = useState<string | null>(null);

  // New Category State
  const [newCatName, setNewCatName] = useState('');
  const [newCatBudget, setNewCatBudget] = useState(0);
  const [isAddingCat, setIsAddingCat] = useState(false);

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

  // Fetch all users for adding member
  const { data: allUsersData } = useQuery<{ success: boolean; users: User[] }>({
    queryKey: ['users'],
    queryFn: () => api.get('/api/users'),
    enabled: isAddMemberOpen,
  });
  const allUsers = allUsersData?.users || [];
  const nonMembers = allUsers.filter((u) => !members.some((m) => m.userId === u.id));

  const totalCategoryAllocation = categories.reduce((sum, c) => sum + (c.budgetAllocation || 0), 0);
  const managerCount = members.filter((m) => m.groupRole === 'GROUP_MANAGER').length;
  const editorCount = members.filter((m) => m.groupRole === 'EDITOR').length;
  const viewerCount = members.filter((m) => m.groupRole === 'VIEWER').length;

  // Save Group Settings
  const handleSaveGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingGroup(true);
    setGroupSaveMsg(null);
    try {
      await api.patch(`/api/groups/${group.id}`, {
        name: name.trim(),
        description: description.trim(),
        budgetLimit,
      });
      queryClient.invalidateQueries({ queryKey: ['groups'] });
      setGroupSaveMsg('Pengaturan grup berhasil disimpan!');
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
        type: 'EXPENSE',
        budgetAllocation: newCatBudget,
      });
      setNewCatName('');
      setNewCatBudget(0);
      queryClient.invalidateQueries({ queryKey: ['group-categories', group.id] });
      queryClient.invalidateQueries({ queryKey: ['analytics', group.id] });
    } catch (err: any) {
      alert(err.message || 'Gagal menambahkan kategori');
    } finally {
      setIsAddingCat(false);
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

  const tabs: Array<{ id: SettingsTab; label: string }> = [
    { id: 'general', label: 'Umum & Pagu' },
    { id: 'categories', label: `Kategori (${categories.length})` },
    { id: 'units', label: `Satuan (${units.length})` },
    { id: 'members', label: `Anggota (${members.length})` },
  ];

  return (
    <div className="flex flex-col">
      {/* Top Control & Sub-Tab Strip */}
      <div className="bg-[#F7F8FA] border-b border-[#DFE3E8] px-3 sm:px-4 py-2 flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex items-center bg-white p-0.5 rounded-[3px] border border-[#C4CBD4] text-xs overflow-x-auto">
          {tabs.map((tab) => {
            const isActive = activeSubTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveSubTab(tab.id)}
                className={clsx(
                  'px-2.5 py-1 rounded-[2px] font-medium transition-colors whitespace-nowrap',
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
          <span className="text-[11px] font-medium text-[#6B7280] px-2 py-1 bg-white border border-[#DFE3E8] rounded-[3px]">
            {canManage ? 'Akses Pengelola' : 'Akses Terbatas'}
          </span>
          {activeSubTab === 'members' && canManage && (
            <Button
              variant="primary"
              size="sm"
              onClick={() => setIsAddMemberOpen(true)}
              icon="fa-solid fa-user-plus"
            >
              Tambah Anggota
            </Button>
          )}
        </div>
      </div>

      {/* Main Recessed Workspace Canvas */}
      <div className="bg-[#F4F5F7] p-3 sm:p-4 space-y-3 min-h-[calc(100vh-88px)]">
        {/* Row 1: 4-Column Group Telemetry Tiles */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="bg-white border border-[#DFE3E8] rounded-[4px] px-4 py-3">
            <span className="label-sm">PAGU ANGGARAN</span>
            <div className="text-lg sm:text-xl font-semibold tabular-data text-[#111827] mt-1">
              {formatRupiah(budgetLimit)}
            </div>
            <div className="text-[11px] text-[#6B7280] tabular-data mt-0.5 truncate">
              Slug: {group.slug}
            </div>
          </div>

          <div className="bg-white border border-[#DFE3E8] rounded-[4px] px-4 py-3">
            <span className="label-sm">KATEGORI BELANJA</span>
            <div className="text-lg sm:text-xl font-semibold tabular-data text-[#111827] mt-1">
              {categories.length} pos
            </div>
            <div className="text-[11px] text-[#6B7280] tabular-data mt-0.5">
              Total alokasi: {formatRupiah(totalCategoryAllocation)}
            </div>
          </div>

          <div className="bg-white border border-[#DFE3E8] rounded-[4px] px-4 py-3">
            <span className="label-sm">SATUAN ITEM</span>
            <div className="text-lg sm:text-xl font-semibold tabular-data text-[#111827] mt-1">
              {units.length} satuan
            </div>
            <div className="text-[11px] text-[#6B7280] mt-0.5">
              Tersedia untuk pencatatan kas
            </div>
          </div>

          <div className="bg-white border border-[#DFE3E8] rounded-[4px] px-4 py-3">
            <span className="label-sm">ANGGOTA TIM</span>
            <div className="text-lg sm:text-xl font-semibold tabular-data text-[#111827] mt-1">
              {members.length} orang
            </div>
            <div className="text-[11px] text-[#6B7280] tabular-data mt-0.5">
              {managerCount} ketua &bull; {editorCount} pencatat &bull; {viewerCount} auditor
            </div>
          </div>
        </div>

        {/* Tab 1: Umum & Pagu */}
        {activeSubTab === 'general' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-start">
            <div className="lg:col-span-7 bg-white border border-[#DFE3E8] rounded-[4px] overflow-hidden">
              <div className="px-4 py-2.5 border-b border-[#DFE3E8] bg-white">
                <h2 className="text-xs font-semibold uppercase tracking-[0.04em] text-[#374151]">
                  Pengaturan Grup &amp; Pagu
                </h2>
              </div>

              <div className="p-4">
                {groupSaveMsg && (
                  <div className="mb-4 p-2.5 bg-[#F0FDF4] border border-emerald-200 text-[#15803D] rounded-[3px] text-xs flex items-center gap-2">
                    <i className="fa-solid fa-check" />
                    <span>{groupSaveMsg}</span>
                  </div>
                )}

                <form onSubmit={handleSaveGroup} className="space-y-3.5">
                  <Input
                    label="Nama Grup Keuangan"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    disabled={!canManage}
                    required
                  />

                  <div>
                    <label className="block text-[11px] font-semibold text-[#374151] uppercase tracking-[0.03em] mb-1">
                      Keterangan Grup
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
                      Pagu Anggaran Keseluruhan (Rp)
                    </label>
                    <input
                      type="text"
                      className="w-full input-base tabular-data font-semibold text-[#111827]"
                      value={formatRupiah(budgetLimit)}
                      onChange={(e) => setBudgetLimit(parseRupiahInput(e.target.value))}
                      disabled={!canManage}
                    />
                  </div>

                  {canManage && (
                    <div className="pt-2 border-t border-[#ECEFF2] flex justify-end">
                      <Button type="submit" variant="primary" size="sm" isLoading={isSavingGroup}>
                        Simpan Perubahan
                      </Button>
                    </div>
                  )}
                </form>
              </div>
            </div>

            <div className="lg:col-span-5 bg-white border border-[#DFE3E8] rounded-[4px] overflow-hidden">
              <div className="px-4 py-2.5 border-b border-[#DFE3E8] bg-white">
                <h3 className="text-xs font-semibold uppercase tracking-[0.04em] text-[#374151]">
                  Ringkasan Profil Grup
                </h3>
              </div>
              <div className="divide-y divide-[#ECEFF2] text-xs">
                <div className="px-4 py-2.5 flex items-center justify-between">
                  <span className="text-[#6B7280]">ID Tautan (Slug)</span>
                  <span className="font-medium text-[#111827] tabular-data">{group.slug}</span>
                </div>
                <div className="px-4 py-2.5 flex items-center justify-between">
                  <span className="text-[#6B7280]">Status Operasional</span>
                  <span className="inline-flex items-center gap-1.5 font-medium text-[#111827]">
                    <span
                      className={clsx(
                        'w-1.5 h-1.5 rounded-full',
                        group.isArchived === 1 ? 'bg-[#D97706]' : 'bg-[#15803D]'
                      )}
                    />
                    <span>{group.isArchived === 1 ? 'Diarsipkan' : 'Aktif'}</span>
                  </span>
                </div>
                <div className="px-4 py-2.5 flex items-center justify-between">
                  <span className="text-[#6B7280]">Hak Akses Anda</span>
                  <span className="font-medium text-[#111827]">
                    {canManage ? 'Pengelola Penuh' : 'Terbatas'}
                  </span>
                </div>
                <div className="px-4 py-2.5 flex items-center justify-between">
                  <span className="text-[#6B7280]">Total Alokasi Kategori</span>
                  <span className="font-semibold text-[#111827] tabular-data">
                    {formatRupiah(totalCategoryAllocation)}
                  </span>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Tab 2: Kategori */}
        {activeSubTab === 'categories' && (
          <div className="bg-white border border-[#DFE3E8] rounded-[4px] overflow-hidden">
            <div className="px-4 py-2.5 border-b border-[#DFE3E8] bg-white flex items-center justify-between">
              <h2 className="text-xs font-semibold uppercase tracking-[0.04em] text-[#374151]">
                Daftar Kategori Belanja
              </h2>
              <span className="text-xs text-[#6B7280] tabular-data">{categories.length} kategori</span>
            </div>

            {canManage && (
              <form
                onSubmit={handleAddCategory}
                className="px-4 py-3 bg-[#F7F8FA] border-b border-[#DFE3E8] flex flex-col sm:flex-row items-end gap-2.5"
              >
                <div className="flex-1 w-full">
                  <Input
                    label="Nama Kategori Baru"
                    placeholder="Contoh: Honorarium, Dokumentasi..."
                    value={newCatName}
                    onChange={(e) => setNewCatName(e.target.value)}
                    required
                  />
                </div>
                <div className="w-full sm:w-44">
                  <label className="block text-[11px] font-semibold text-[#374151] uppercase tracking-[0.03em] mb-1">
                    Alokasi Pagu (Rp)
                  </label>
                  <input
                    type="text"
                    className="w-full input-base tabular-data text-[#111827]"
                    placeholder="Rp 0"
                    value={newCatBudget ? formatRupiah(newCatBudget) : ''}
                    onChange={(e) => setNewCatBudget(parseRupiahInput(e.target.value))}
                  />
                </div>
                <Button type="submit" variant="primary" size="md" isLoading={isAddingCat} icon="fa-solid fa-plus">
                  Tambah Kategori
                </Button>
              </form>
            )}

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="h-8 bg-[#F3F4F6] border-b border-[#DFE3E8]">
                    <th className="px-4 w-12 text-center label-sm border-r border-[#E5E7EB]/80">#</th>
                    <th className="px-4 label-sm border-r border-[#E5E7EB]/80">Nama Kategori</th>
                    <th className="px-4 text-right label-sm border-r border-[#E5E7EB]/80">Alokasi Pagu</th>
                    <th className="px-4 text-right label-sm">Porsi Pagu</th>
                  </tr>
                </thead>
                <tbody>
                  {categories.map((c, idx) => {
                    const share =
                      budgetLimit > 0 ? ((c.budgetAllocation / budgetLimit) * 100).toFixed(1) : '0.0';
                    return (
                      <tr key={c.id} className="h-[34px] border-b border-[#ECEFF2] hover:bg-[#F7F8FA]">
                        <td className="px-4 text-center tabular-data text-[#6B7280]">{idx + 1}</td>
                        <td className="px-4 font-medium text-[#111827]">{c.name}</td>
                        <td className="px-4 text-right tabular-data text-[#111827] font-medium">
                          {formatRupiah(c.budgetAllocation)}
                        </td>
                        <td className="px-4 text-right tabular-data text-[#6B7280]">{share}%</td>
                      </tr>
                    );
                  })}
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
                Daftar Satuan Item
              </h2>
              <span className="text-xs text-[#6B7280] tabular-data">{units.length} satuan</span>
            </div>

            {canManage && (
              <form
                onSubmit={handleAddUnit}
                className="px-4 py-3 bg-[#F7F8FA] border-b border-[#DFE3E8] flex items-end gap-2"
              >
                <div className="w-64">
                  <Input
                    label="Tambah Satuan Baru"
                    placeholder="Contoh: Galon, Rim, Dus..."
                    value={newUnitName}
                    onChange={(e) => setNewUnitName(e.target.value)}
                    required
                  />
                </div>
                <Button type="submit" variant="primary" size="md" icon="fa-solid fa-plus">
                  Tambah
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
                Daftar Anggota &amp; Hak Akses
              </h2>
              <span className="text-xs text-[#6B7280] tabular-data">{members.length} anggota</span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="h-8 bg-[#F3F4F6] border-b border-[#DFE3E8]">
                    <th className="px-4 label-sm border-r border-[#E5E7EB]/80">Nama</th>
                    <th className="px-4 label-sm border-r border-[#E5E7EB]/80">Email</th>
                    <th className="px-4 label-sm border-r border-[#E5E7EB]/80">Peran Grup</th>
                    {canManage && <th className="px-4 text-right label-sm">Aksi</th>}
                  </tr>
                </thead>
                <tbody>
                  {members.map((m) => (
                    <tr key={m.id} className="h-[38px] border-b border-[#ECEFF2] hover:bg-[#F7F8FA]">
                      <td className="px-4 font-medium text-[#111827]">
                        <div className="flex items-center gap-2">
                          <span className="w-5 h-5 rounded-[3px] bg-[#1F2937] text-white flex items-center justify-center text-[10px] font-semibold">
                            {m.name.charAt(0).toUpperCase()}
                          </span>
                          <span>{m.name}</span>
                        </div>
                      </td>
                      <td className="px-4 tabular-data text-[#4B5563]">{m.email}</td>
                      <td className="px-4">
                        {canManage ? (
                          <select
                            value={m.groupRole}
                            onChange={(e) => handleUpdateRole(m.userId, e.target.value as any)}
                            className="h-7 px-2 rounded-[3px] border border-[#C4CBD4] bg-white text-xs text-[#111827] focus:outline-none focus:border-[#1F2937]"
                          >
                            <option value="GROUP_MANAGER">Ketua / Bendahara Utama</option>
                            <option value="EDITOR">Staf Pencatat / Panitia</option>
                            <option value="VIEWER">Auditor / Pengawas</option>
                          </select>
                        ) : (
                          <span className="text-xs text-[#374151]">
                            {m.groupRole === 'GROUP_MANAGER'
                              ? 'Ketua / Bendahara'
                              : m.groupRole === 'EDITOR'
                              ? 'Staf Pencatat'
                              : 'Auditor'}
                          </span>
                        )}
                      </td>
                      {canManage && (
                        <td className="px-4 text-right">
                          <button
                            type="button"
                            onClick={() => handleRemoveMember(m.userId, m.name)}
                            className="w-6 h-6 rounded-[3px] text-[#9CA3AF] hover:text-[#C92A2A] hover:bg-rose-50 inline-flex items-center justify-center transition-colors"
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
            <div className="p-2.5 bg-rose-50 border border-rose-200 text-[#C92A2A] rounded-[3px] text-xs flex items-center gap-2">
              <i className="fa-solid fa-triangle-exclamation" />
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
              <option value="GROUP_MANAGER">Ketua / Bendahara (GROUP_MANAGER)</option>
              <option value="EDITOR">Staf Pencatat (EDITOR)</option>
              <option value="VIEWER">Auditor / Pengawas (VIEWER)</option>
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
    </div>
  );
};
