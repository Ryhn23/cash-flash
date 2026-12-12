import React from 'react';
import { motion } from 'framer-motion';
import { useAppStore } from '../../store/useAppStore.js';
import { useTranslation } from '../../i18n/index.js';
import { EASE_CORPORATE, MOTION_DURATION } from '../../utils/motion.js';
import clsx from 'clsx';

export interface MobileBottomNavProps {
  onOpenMobileSidebar: () => void;
  anomalyCount?: number;
}

export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({
  onOpenMobileSidebar,
  anomalyCount = 0,
}) => {
  const { activeTab, setActiveTab, activeGroup } = useAppStore();
  const { t } = useTranslation();

  const isMoreActive = activeTab === 'settings' || activeTab === 'admin' || activeTab === 'help';

  const items: Array<{
    id: 'dashboard' | 'ledger' | 'documents' | 'reports';
    label: string;
    icon: string;
    badge?: number;
  }> = [
    { id: 'dashboard', label: t('nav.dashboard'), icon: 'fa-solid fa-chart-line' },
    {
      id: 'ledger',
      label: activeGroup?.groupType === 'MAIN' ? t('nav.cashIn') : t('nav.ledger'),
      icon: 'fa-solid fa-table-list',
      badge: anomalyCount > 0 ? anomalyCount : undefined,
    },
    { id: 'documents', label: t('nav.documents'), icon: 'fa-solid fa-folder-open' },
    { id: 'reports', label: t('nav.reports'), icon: 'fa-solid fa-file-invoice' },
  ];

  return (
    <nav
      aria-label="Mobile navigation"
      className="md:hidden no-print fixed bottom-0 inset-x-0 z-30 bg-white border-t border-[#DFE3E8] pb-safe"
    >
      <div className="grid grid-cols-5 h-14">
        {items.map((item) => {
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              aria-current={isActive ? 'page' : undefined}
              className={clsx(
                'relative flex flex-col items-center justify-center gap-0.5 min-h-[56px] px-1 transition-colors',
                isActive ? 'text-[#111827] font-semibold' : 'text-[#6B7280] active:bg-[#F7F8FA]'
              )}
            >
              {isActive && (
                <motion.span
                  layoutId="mobile-bottom-active"
                  transition={{ duration: MOTION_DURATION.fast, ease: EASE_CORPORATE }}
                  className="absolute top-0 inset-x-3 h-[2px] bg-[#1F2937] rounded-b"
                />
              )}
              <div className="relative flex items-center justify-center">
                <i className={clsx(item.icon, 'text-sm')} aria-hidden="true" />
                {item.badge !== undefined && (
                  <span className="absolute -top-1.5 -right-2.5 min-w-[14px] h-[14px] px-1 rounded-full bg-[#1F2937] text-white text-[9px] font-semibold leading-[14px] text-center tabular-data">
                    {item.badge}
                  </span>
                )}
              </div>
              <span className="text-[10px] leading-tight truncate max-w-full">{item.label}</span>
            </button>
          );
        })}

        <button
          type="button"
          onClick={onOpenMobileSidebar}
          className={clsx(
            'relative flex flex-col items-center justify-center gap-0.5 min-h-[56px] px-1 transition-colors',
            isMoreActive ? 'text-[#111827] font-semibold' : 'text-[#6B7280] active:bg-[#F7F8FA]'
          )}
        >
          {isMoreActive && (
            <motion.span
              layoutId="mobile-bottom-active"
              transition={{ duration: MOTION_DURATION.fast, ease: EASE_CORPORATE }}
              className="absolute top-0 inset-x-3 h-[2px] bg-[#1F2937] rounded-b"
            />
          )}
          <i className="fa-solid fa-bars text-sm" aria-hidden="true" />
          <span className="text-[10px] leading-tight truncate max-w-full">{t('nav.more')}</span>
        </button>
      </div>
    </nav>
  );
};
