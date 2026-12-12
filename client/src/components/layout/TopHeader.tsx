import React from 'react';
import { motion } from 'framer-motion';
import { useAppStore } from '../../store/useAppStore.js';
import { WorkspaceSwitcher } from './WorkspaceSwitcher.js';
import { Button } from '../ui/Button.js';
import { LanguageSwitcher } from '../ui/LanguageSwitcher.js';
import { BrandLogo } from '../ui/BrandLogo.js';
import { useTranslation } from '../../i18n/index.js';
import { EASE_CORPORATE, MOTION_DURATION } from '../../utils/motion.js';
import clsx from 'clsx';

export interface TopHeaderProps {
  onOpenMobileSidebar: () => void;
  reconciliationStatus?: 'OK - Sama' | 'Selisih';
  remainingPercentage?: number;
}

export const TopHeader: React.FC<TopHeaderProps> = ({
  onOpenMobileSidebar,
}) => {
  const {
    user,
    activeGroup,
    activeTab,
    toggleActivityDrawer,
    isSidebarVisible,
    toggleSidebar,
    brandName,
    organizationName,
  } = useAppStore();

  const { t } = useTranslation();

  const getTabHeading = () => {
    switch (activeTab) {
      case 'dashboard':
        return t('nav.dashboardTitle');
      case 'ledger':
        return activeGroup?.groupType === 'MAIN' ? t('nav.cashInTitle') : t('nav.ledgerTitle');
      case 'documents':
        return t('nav.documentsTitle');
      case 'reports':
        return t('nav.reportsTitle');
      case 'settings':
        return t('nav.settingsTitle');
      case 'admin':
        return t('nav.adminTitle');
      case 'help':
        return t('nav.helpTitle');
      default:
        return t('nav.dashboardTitle');
    }
  };

  return (
    <header className="no-print sticky top-0 z-20 min-h-[52px] md:h-12 bg-white border-b border-[#DFE3E8] px-2.5 sm:px-4 flex items-center justify-between gap-2 no-gradient">
      {/* Left: Sidebar toggle & Enterprise Breadcrumb */}
      <div className="flex items-center gap-1 sm:gap-1.5 min-w-0 flex-1">
        {/* Mobile sidebar trigger */}
        <button
          type="button"
          onClick={onOpenMobileSidebar}
          className="md:hidden w-9 h-9 rounded-[3px] text-[#4B5563] hover:text-[#111827] hover:bg-[#ECEEF2] flex items-center justify-center transition-colors shrink-0"
          aria-label={t('nav.openNav')}
          title={t('nav.openNav')}
        >
          <i className="fa-solid fa-bars text-sm" />
        </button>

        {/* Desktop sidebar toggle */}
        <button
          type="button"
          onClick={toggleSidebar}
          className="hidden md:flex w-7 h-7 rounded-[3px] text-[#4B5563] hover:text-[#111827] hover:bg-[#ECEEF2] items-center justify-center transition-colors shrink-0"
          aria-label={isSidebarVisible ? t('nav.hideSidebar') : t('nav.showSidebar')}
          title={isSidebarVisible ? t('nav.hideSidebar') : t('nav.showSidebar')}
        >
          <i className={clsx('text-xs', isSidebarVisible ? 'fa-solid fa-bars-staggered' : 'fa-solid fa-bars')} />
        </button>

        {/* Breadcrumb */}
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="hidden md:inline-flex items-center gap-1.5 text-[13px] font-semibold text-[#6B7280] tracking-tight">
            <BrandLogo size={16} className="text-[#1F2937]" />
            <span>
              {brandName}
              {organizationName && (
                <span className="hidden lg:inline font-normal text-[#9CA3AF]">
                  {' '}
                  {t('brand.forPrefix')} {organizationName}
                </span>
              )}
            </span>
          </span>
          <i className="hidden md:inline fa-solid fa-chevron-right text-[9px] text-[#9CA3AF]" />
          {activeGroup?.parentName && (
            <>
              <span className="hidden lg:inline text-xs text-[#6B7280] truncate max-w-[140px]">
                {activeGroup.parentName}
              </span>
              <i className="hidden lg:inline fa-solid fa-chevron-right text-[9px] text-[#9CA3AF]" />
            </>
          )}
          <WorkspaceSwitcher />
          <i className="hidden md:inline fa-solid fa-chevron-right text-[9px] text-[#9CA3AF]" />
          <motion.h1
            key={activeTab}
            initial={{ opacity: 0, x: -3 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: MOTION_DURATION.fast, ease: EASE_CORPORATE }}
            className="hidden md:block text-sm font-semibold text-[#111827] tracking-tight truncate"
          >
            {getTabHeading()}
          </motion.h1>
        </div>
      </div>

      {/* Right: User Identity & Activity */}
      <div className="flex items-center gap-1.5 shrink-0">
        {user && (
          <>
            <div className="hidden sm:inline-flex items-center gap-1.5 px-2 py-1 text-[13px] text-[#374151]">
              <i className="fa-regular fa-user text-xs text-[#6B7280]" aria-hidden="true" />
              <span className="font-medium truncate max-w-[140px]">{user.name}</span>
            </div>
            <div className="hidden sm:block h-4 w-px bg-[#DFE3E8]" />
          </>
        )}

        <div className="hidden md:inline-flex">
          <Button
            variant="ghost"
            size="sm"
            onClick={toggleActivityDrawer}
            title={t('nav.activityTitle')}
            aria-label={t('nav.activityTitle')}
            icon="fa-solid fa-clock-rotate-left"
          >
            <span>{t('nav.activity')}</span>
          </Button>
        </div>

        <LanguageSwitcher />
      </div>
    </header>
  );
};
