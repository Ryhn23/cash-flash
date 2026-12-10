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

  // Auto-select first group if none active
  React.useEffect(() => {
    if (groups.length > 0 && !activeGroup) {
      setActiveGroup(groups[0]);
    }
  }, [groups, activeGroup, setActiveGroup]);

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
                {groups.map((g) => {
                  const isSelected = activeGroup?.id === g.id;
                  return (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() => handleSelect(g)}
                      className={clsx(
                        'w-full text-left px-3 py-2 flex items-center justify-between text-xs hover:bg-[#F7F8FA] transition-colors',
                        isSelected && 'bg-[#ECEEF2] font-semibold text-[#111827]'
                      )}
                    >
                      <div className="min-w-0">
                        <div className="text-[#111827] font-medium truncate">{g.name}</div>
                        <div className="text-[11px] text-[#6B7280] tabular-data">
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
