import React, { useState } from 'react';
import { AnimatePresence } from 'framer-motion';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../api/client.js';
import { useAppStore } from '../../store/useAppStore.js';
import { useTranslation } from '../../i18n/index.js';
import { DropdownMotion } from '../../utils/motion.js';
import type { FinancialGroup } from '../../types/index.js';
import clsx from 'clsx';

export const WorkspaceSwitcher: React.FC = () => {
  const [isOpen, setIsOpen] = useState(false);
  const { activeGroup, setActiveGroup } = useAppStore();
  const { t } = useTranslation();

  const { data: groupsData, isLoading } = useQuery<{ success: boolean; groups: FinancialGroup[] }>({
    queryKey: ['groups'],
    queryFn: () => api.get('/api/groups'),
  });

  const groups = groupsData?.groups || [];

  // Auto-select first group if none active, and keep activeGroup synced with latest metadata
  React.useEffect(() => {
    if (groups.length === 0) return;
    if (!activeGroup) {
      const preferred = groups.find((g) => g.groupType === 'MAIN') || groups[0];
      setActiveGroup(preferred);
    } else {
      const fresh = groups.find((g) => g.id === activeGroup.id);
      if (fresh && (fresh.groupType !== activeGroup.groupType || fresh.parentId !== activeGroup.parentId || fresh.name !== activeGroup.name || fresh.currency !== activeGroup.currency)) {
        setActiveGroup(fresh);
      }
    }
  }, [groups, activeGroup, setActiveGroup]);

  const orderedGroups = React.useMemo(() => {
    const mainGroups = groups.filter((g) => g.groupType === 'MAIN');
    const subGroups = groups.filter((g) => g.groupType !== 'MAIN');
    const mainIds = new Set(mainGroups.map((m) => m.id));
    const result: Array<{ group: FinancialGroup; indent: boolean }> = [];

    for (const m of mainGroups) {
      result.push({ group: m, indent: false });
      for (const s of subGroups) {
        if (s.parentId === m.id) {
          result.push({ group: s, indent: true });
        }
      }
    }
    for (const s of subGroups) {
      if (!s.parentId || !mainIds.has(s.parentId)) {
        result.push({ group: s, indent: false });
      }
    }
    return result;
  }, [groups]);

  const handleSelect = (g: FinancialGroup) => {
    setActiveGroup(g);
    setIsOpen(false);
  };

  const getRoleShort = (role?: string) => {
    switch (role) {
      case 'GROUP_MANAGER':
        return t('role.GROUP_MANAGER');
      case 'EDITOR':
        return t('role.EDITOR');
      case 'VIEWER':
        return t('role.VIEWER');
      default:
        return t('role.MEMBER');
    }
  };

  return (
    <div className="relative inline-flex items-center">
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className="h-9 md:h-7 px-2 rounded-[3px] hover:bg-[#ECEEF2] text-xs font-medium text-[#374151] inline-flex items-center gap-1.5 transition-colors focus:outline-none"
        title={t('nav.selectGroup')}
      >
        <span className="truncate max-w-[210px] sm:max-w-[300px] md:max-w-[220px]">
          {activeGroup?.name || (isLoading ? t('nav.loadingGroup') : t('nav.selectGroup'))}
        </span>
        <i
          className={clsx(
            'fa-solid fa-chevron-down text-[9px] text-[#6B7280] transition-transform duration-150',
            isOpen && 'rotate-180'
          )}
        />
      </button>

      <AnimatePresence>
        {isOpen && (
          <>
            <div className="fixed inset-0 z-40" onClick={() => setIsOpen(false)} />
            <DropdownMotion className="absolute left-0 top-full mt-1 w-[min(17rem,calc(100vw-1.5rem))] bg-white border border-[#C4CBD4] rounded-[3px] z-50 py-1 overflow-hidden shadow-md">
              <div className="px-3 py-1.5 border-b border-[#DFE3E8] bg-[#F7F8FA]">
                <span className="text-[10px] font-semibold text-[#6B7280] uppercase tracking-[0.04em]">
                  {t('nav.financialGroups')}
                </span>
              </div>
              <div className="max-h-60 overflow-y-auto divide-y divide-[#ECEFF2]">
                {orderedGroups.map(({ group: g, indent }) => {
                  const isSelected = activeGroup?.id === g.id;
                  const isMain = g.groupType === 'MAIN';
                  return (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() => handleSelect(g)}
                      className={clsx(
                        'w-full text-left py-2 pr-3 flex items-center justify-between text-xs hover:bg-[#F7F8FA] transition-colors',
                        indent ? 'pl-6' : 'pl-3',
                        isSelected && 'bg-[#ECEEF2] font-semibold text-[#111827]'
                      )}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 min-w-0">
                          {indent && <span className="text-[#9CA3AF] text-[10px]">└</span>}
                          <span className="text-[#111827] font-medium truncate">{g.name}</span>
                          {isMain && (
                            <span className="px-1 py-0.5 rounded-[2px] bg-[#1F2937] text-white text-[9px] font-semibold uppercase tracking-wide shrink-0">
                              {t('group.mainBadge')}
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-[#6B7280] tabular-data truncate">
                          {!indent && g.parentName ? `${g.parentName} · ` : ''}
                          {t('nav.txCountShort', { count: g.transactionCount || 0 })} &bull; {getRoleShort(g.userRole)}
                        </div>
                      </div>
                      {isSelected && <i className="fa-solid fa-check text-[11px] text-[#111827] shrink-0 ml-2" />}
                    </button>
                  );
                })}
                {groups.length === 0 && !isLoading && (
                  <div className="px-3 py-3 text-center text-xs text-[#6B7280]">
                    {t('nav.noGroups')}
                  </div>
                )}
              </div>
            </DropdownMotion>
          </>
        )}
      </AnimatePresence>
    </div>
  );
};
