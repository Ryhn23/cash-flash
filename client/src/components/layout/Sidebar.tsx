import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useAppStore } from '../../store/useAppStore.js';
import { api } from '../../api/client.js';
import { useTranslation } from '../../i18n/index.js';
import { EASE_CORPORATE, MOTION_DURATION } from '../../utils/motion.js';
import { BrandLogo } from '../ui/BrandLogo.js';
import clsx from 'clsx';

export interface SidebarProps {
  isMobileOpen: boolean;
  onCloseMobile: () => void;
  anomalyCount?: number;
}

export const Sidebar: React.FC<SidebarProps> = ({ isMobileOpen, onCloseMobile, anomalyCount = 0 }) => {
  const {
    user,
    activeGroup,
    activeTab,
    setActiveTab,
    toggleActivityDrawer,
    logout,
    isSidebarVisible,
    brandName,
    organizationName,
  } = useAppStore();

  const { t } = useTranslation();

  const handleLogout = async () => {
    try {
      await api.post('/api/auth/logout');
    } catch {
      // Ignore
    }
    logout();
  };

  const canAccessSettings =
    user?.systemRole === 'SUPER_ADMIN' ||
    (!!activeGroup && activeGroup.userRole !== 'VIEWER');

  const isMainGroup = activeGroup?.groupType === 'MAIN';

  const navItems = [
    {
      id: 'dashboard',
      shortLabel: t('nav.dashboard'),
      title: t('nav.dashboard'),
      icon: 'fa-solid fa-chart-pie',
    },
    {
      id: 'ledger',
      shortLabel: isMainGroup ? t('nav.cashIn') : t('nav.ledger'),
      title: isMainGroup ? t('nav.cashInTitle') : t('nav.ledgerTitle'),
      icon: 'fa-solid fa-table-list',
      badge: anomalyCount > 0 ? anomalyCount : undefined,
    },
    {
      id: 'documents',
      shortLabel: t('nav.documents'),
      title: t('nav.documentsTitle'),
      icon: 'fa-solid fa-folder-open',
    },
    {
      id: 'reports',
      shortLabel: t('nav.reports'),
      title: t('nav.reportsTitle'),
      icon: 'fa-solid fa-file-lines',
    },
  ];

  if (canAccessSettings) {
    navItems.push({
      id: 'settings',
      shortLabel: t('nav.settings'),
      title: t('nav.settingsTitle'),
      icon: 'fa-solid fa-sliders',
    });
  }

  if (user?.systemRole === 'SUPER_ADMIN') {
    navItems.push({
      id: 'admin',
      shortLabel: t('nav.admin'),
      title: t('nav.adminTitle'),
      icon: 'fa-solid fa-shield-halved',
    });
  }

  const railContent = (isMobileDrawer = false) => (
    <div className="flex flex-col h-full bg-[#F7F8FA] border-r border-[#DFE3E8] select-none">
      {/* Brand Mark */}
      <div className="h-11 border-b border-[#DFE3E8] flex items-center justify-between px-3 shrink-0 bg-[#F7F8FA]">
        <div className={clsx('flex items-center gap-2', !isMobileDrawer && 'mx-auto')}>
          <BrandLogo size={22} className="text-[#1F2937]" />
          {isMobileDrawer && (
            <div className="min-w-0">
              <span className="font-bold text-xs tracking-tight text-[#111827] block truncate">
                {brandName}
              </span>
              {organizationName && (
                <span className="text-[11px] text-[#6B7280] block truncate">
                  {t('brand.forPrefix')} {organizationName}
                </span>
              )}
            </div>
          )}
        </div>
        {isMobileDrawer && (
          <button
            type="button"
            onClick={onCloseMobile}
            className="p-1 text-[#6B7280] hover:text-[#111827] rounded-[3px]"
            aria-label={t('nav.closeNav')}
          >
            <i className="fa-solid fa-xmark text-sm" />
          </button>
        )}
      </div>

      {/* Navigation Links */}
      <nav className="flex-1 py-1.5 overflow-y-auto">
        {navItems.map((item) => {
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setActiveTab(item.id as any);
                onCloseMobile();
              }}
              title={item.title}
              className={clsx(
                'relative w-full transition-colors cursor-pointer',
                isMobileDrawer
                  ? 'flex items-center gap-2.5 px-3.5 py-2.5 text-left text-[13px]'
                  : 'flex flex-col items-center justify-center py-3 px-1 gap-1',
                isActive
                  ? 'bg-[#ECEEF2] text-[#111827] font-semibold'
                  : 'text-[#4B5563] hover:bg-[#ECEEF2]/60 hover:text-[#111827]'
              )}
            >
              {isActive && (
                <motion.span
                  layoutId={isMobileDrawer ? 'sidebar-active-mobile' : 'sidebar-active-desktop'}
                  transition={{ duration: MOTION_DURATION.base, ease: EASE_CORPORATE }}
                  className="absolute left-0 top-1 bottom-1 w-[3px] bg-[#1F2937] rounded-r"
                />
              )}
              <div className="relative flex items-center justify-center">
                <i className={clsx(item.icon, isMobileDrawer ? 'text-sm w-4 text-center' : 'text-base')} />
                {!isMobileDrawer && item.badge && (
                  <span className="absolute -top-1.5 -right-2.5 min-w-[14px] h-[14px] px-1 rounded-full bg-[#1F2937] text-white text-[9px] font-semibold leading-[14px] text-center tabular-data">
                    {item.badge}
                  </span>
                )}
              </div>
              <span className={clsx(isMobileDrawer ? 'flex-1 truncate' : 'text-[11px] leading-tight tracking-tight text-center')}>
                {isMobileDrawer ? item.title : item.shortLabel}
              </span>
              {isMobileDrawer && item.badge && (
                <span className="px-1.5 py-0.5 rounded-[3px] bg-[#ECEEF2] text-[#111827] text-[10px] font-semibold tabular-data">
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Bottom Utility Actions */}
      <div className="border-t border-[#DFE3E8] py-1.5 shrink-0 bg-[#F7F8FA]">
        <button
          type="button"
          onClick={() => {
            setActiveTab('help');
            onCloseMobile();
          }}
          title={t('nav.helpTitle')}
          aria-label={t('nav.help')}
          className={clsx(
            'w-full transition-colors relative',
            activeTab === 'help'
              ? 'bg-[#ECEEF2] text-[#111827] font-semibold'
              : 'text-[#4B5563] hover:bg-[#ECEEF2]/70 hover:text-[#111827]',
            isMobileDrawer
              ? 'flex items-center gap-2.5 px-3.5 py-2 text-xs'
              : 'flex flex-col items-center justify-center py-2.5 px-1 gap-1'
          )}
        >
          {activeTab === 'help' && (
            <motion.span
              layoutId={isMobileDrawer ? 'sidebar-active-mobile' : 'sidebar-active-desktop'}
              transition={{ duration: MOTION_DURATION.base, ease: EASE_CORPORATE }}
              className="absolute left-0 top-1 bottom-1 w-[3px] bg-[#1F2937] rounded-r"
            />
          )}
          <i className="fa-regular fa-circle-question text-xs" />
          <span className={clsx(isMobileDrawer ? '' : 'text-[10px] leading-tight')}>
            {isMobileDrawer ? t('nav.helpTitle') : t('nav.help')}
          </span>
        </button>

        <button
          type="button"
          onClick={() => {
            toggleActivityDrawer();
            onCloseMobile();
          }}
          title={t('nav.activityTitle')}
          className={clsx(
            'w-full text-[#4B5563] hover:bg-[#ECEEF2]/70 hover:text-[#111827] transition-colors',
            isMobileDrawer
              ? 'flex items-center gap-2.5 px-3.5 py-2 text-xs'
              : 'flex flex-col items-center justify-center py-2.5 px-1 gap-1'
          )}
        >
          <i className="fa-solid fa-clock-rotate-left text-xs" />
          <span className={clsx(isMobileDrawer ? '' : 'text-[10px] leading-tight')}>
            {isMobileDrawer ? t('nav.activityTitle') : t('nav.activityLog')}
          </span>
        </button>

        <button
          type="button"
          onClick={handleLogout}
          title={t('nav.logoutTitle')}
          className={clsx(
            'w-full text-[#4B5563] hover:bg-[#ECEEF2]/70 hover:text-[#111827] transition-colors',
            isMobileDrawer
              ? 'flex items-center gap-2.5 px-3.5 py-2 text-xs'
              : 'flex flex-col items-center justify-center py-2.5 px-1 gap-1'
          )}
        >
          <i className="fa-solid fa-arrow-right-from-bracket text-xs" />
          <span className={clsx(isMobileDrawer ? '' : 'text-[10px] leading-tight')}>{t('nav.logout')}</span>
        </button>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Collapsible 78px Icon Rail */}
      <aside
        className={clsx(
          'no-print hidden md:block fixed inset-y-0 left-0 z-30 w-[78px] transition-transform duration-150 ease-in-out',
          !isSidebarVisible && '-translate-x-full pointer-events-none'
        )}
      >
        {railContent(false)}
      </aside>

      {/* Mobile Off-Canvas Drawer */}
      <AnimatePresence>
        {isMobileOpen && (
          <div className="md:hidden fixed inset-0 z-50 flex">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: MOTION_DURATION.fast, ease: EASE_CORPORATE }}
              className="fixed inset-0 bg-black/45"
              onClick={onCloseMobile}
            />
            <motion.div
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ duration: MOTION_DURATION.drawer, ease: EASE_CORPORATE }}
              className="relative w-56 max-w-[80vw] h-full z-10"
            >
              {railContent(true)}
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </>
  );
};
