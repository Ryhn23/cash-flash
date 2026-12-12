import React, { useEffect, useState, Suspense } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useAppStore } from './store/useAppStore.js';
import { useTranslation } from './i18n/index.js';
import { api } from './api/client.js';
import { LoginPage } from './pages/LoginPage.js';
import { Sidebar } from './components/layout/Sidebar.js';
import { TopHeader } from './components/layout/TopHeader.js';
import { MobileBottomNav } from './components/layout/MobileBottomNav.js';
import { BrandLogo } from './components/ui/BrandLogo.js';
import type { AnalyticsReport } from './types/index.js';
import { PageTransition } from './utils/motion.js';
import clsx from 'clsx';

// Lazy-loaded route views to optimize initial bundle size
const DashboardPage = React.lazy(() =>
  import('./pages/DashboardPage.js').then((m) => ({ default: m.DashboardPage }))
);
const LedgerPage = React.lazy(() =>
  import('./pages/LedgerPage.js').then((m) => ({ default: m.LedgerPage }))
);
const DocumentsPage = React.lazy(() =>
  import('./pages/DocumentsPage.js').then((m) => ({ default: m.DocumentsPage }))
);
const ReportsPage = React.lazy(() =>
  import('./pages/ReportsPage.js').then((m) => ({ default: m.ReportsPage }))
);
const GroupSettingsView = React.lazy(() =>
  import('./components/settings/GroupSettingsView.js').then((m) => ({ default: m.GroupSettingsView }))
);
const AdminManagementView = React.lazy(() =>
  import('./components/admin/AdminManagementView.js').then((m) => ({ default: m.AdminManagementView }))
);
const HelpPage = React.lazy(() =>
  import('./pages/HelpPage.js').then((m) => ({ default: m.HelpPage }))
);
const ActivityFeedDrawer = React.lazy(() =>
  import('./components/audit/ActivityFeedDrawer.js').then((m) => ({ default: m.ActivityFeedDrawer }))
);

const ViewSuspenseFallback: React.FC = () => {
  const { t } = useTranslation();
  return (
    <div className="py-24 flex flex-col items-center justify-center text-[#6B7280]">
      <i className="fa-solid fa-circle-notch fa-spin text-xl text-[#1F2937] mb-2" />
      <span className="text-xs font-medium">{t('common.loading')}</span>
    </div>
  );
};

export const App: React.FC = () => {
  const {
    user,
    setUser,
    setCsrfToken,
    activeTab,
    setActiveTab,
    activeGroup,
    isSidebarVisible,
    language,
    brandName,
    organizationName,
    setBrandName,
    setOrganizationName,
    setLoginAppearance,
  } = useAppStore();
  const { t } = useTranslation();
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);

  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);

  useEffect(() => {
    if (organizationName) {
      const connector = language === 'en' ? 'for' : 'untuk';
      document.title = `${brandName} ${connector} ${organizationName}`;
    } else {
      const suffix = language === 'en' ? 'Financial Management System' : 'Sistem Manajemen Keuangan';
      document.title = `${brandName} | ${suffix}`;
    }
  }, [brandName, organizationName, language]);

  // Load dynamic brand, organization & login appearance settings on boot
  useEffect(() => {
    let cancelled = false;
    api
      .get<{ success: boolean; brandName: string; organizationName?: string }>('/api/settings/brand')
      .then((res) => {
        if (!cancelled) {
          if (res?.brandName) setBrandName(res.brandName);
          if (res?.organizationName !== undefined) setOrganizationName(res.organizationName);
        }
      })
      .catch(() => {
        // Fallback to stored/default brand
      });

    api
      .get<{
        success: boolean;
        bgMode: 'default' | 'custom' | 'none';
        bgUrl: string | null;
        blur: number;
        overlay: number;
      }>('/api/settings/login-appearance')
      .then((res) => {
        if (!cancelled && res?.bgMode) {
          setLoginAppearance({
            bgMode: res.bgMode,
            bgUrl: res.bgUrl,
            blur: res.blur,
            overlay: res.overlay,
          });
        }
      })
      .catch(() => {
        // Fallback to stored/default appearance
      });

    return () => {
      cancelled = true;
    };
  }, [setBrandName, setOrganizationName, setLoginAppearance]);

  // Check existing session on boot
  useEffect(() => {
    async function checkAuth() {
      try {
        const res = await api.get<{ success: boolean; user: any; csrfToken?: string }>('/api/auth/me');
        if (res.user) {
          setUser(res.user);
          if (res.csrfToken) {
            setCsrfToken(res.csrfToken);
          }
        }
      } catch {
        setUser(null);
      } finally {
        setIsCheckingAuth(false);
      }
    }
    checkAuth();
  }, [setUser, setCsrfToken]);

  // Query analytics for telemetry status indicators in Sidebar
  const { data: analyticsData } = useQuery<{ success: boolean } & AnalyticsReport>({
    queryKey: ['analytics', activeGroup?.id],
    queryFn: () => (activeGroup ? api.get(`/api/groups/${activeGroup.id}/analytics`) : Promise.reject('No group')),
    enabled: !!activeGroup,
  });

  const canAccessSettings =
    user?.systemRole === 'SUPER_ADMIN' ||
    (!!activeGroup && activeGroup.userRole !== 'VIEWER');

  useEffect(() => {
    if (user && activeTab === 'settings' && !canAccessSettings) {
      setActiveTab('dashboard');
    }
  }, [user, activeTab, canAccessSettings, setActiveTab]);

  if (isCheckingAuth) {
    return (
      <div className="min-h-screen bg-white flex flex-col items-center justify-center text-[#6B7280]">
        <BrandLogo size={32} className="text-[#1F2937] mb-3" />
        <i className="fa-solid fa-circle-notch fa-spin text-base text-[#1F2937]" />
        <span className="text-xs font-medium text-[#4B5563] mt-2">{t('common.checkingSession')}</span>
      </div>
    );
  }

  if (!user) {
    return <LoginPage />;
  }

  const canManage = activeGroup?.userRole === 'GROUP_MANAGER' || user.systemRole === 'SUPER_ADMIN';
  const reconciliationStatus = analyticsData?.kpis?.reconciliationStatus;
  const remainingPercentage = analyticsData?.kpis?.remainingPercentage ?? 100;
  const anomalyCount = analyticsData?.kpis?.needsReviewCount ?? 0;

  return (
    <div className="min-h-screen bg-white flex text-[#111827] selection:bg-[#1F2937] selection:text-white">
      {/* 1. Compact 72px Operational Rail */}
      <Sidebar
        isMobileOpen={isMobileSidebarOpen}
        onCloseMobile={() => setIsMobileSidebarOpen(false)}
        anomalyCount={anomalyCount}
      />

      {/* 2. Main Fluid Workspace */}
      <div
        className={clsx(
          'print-reset-pad flex-1 flex flex-col min-w-0 transition-all duration-150 ease-in-out',
          isSidebarVisible ? 'md:pl-[78px]' : 'pl-0'
        )}
      >
        <TopHeader
          onOpenMobileSidebar={() => setIsMobileSidebarOpen(true)}
          reconciliationStatus={reconciliationStatus}
          remainingPercentage={remainingPercentage}
        />

        <main className="flex-1 w-full pb-14 md:pb-0">
          <Suspense fallback={<ViewSuspenseFallback />}>
            <PageTransition key={`${activeTab}-${activeGroup?.id ?? 'none'}`}>
              {activeTab === 'dashboard' && <DashboardPage />}
              {activeTab === 'ledger' && <LedgerPage />}
              {activeTab === 'documents' && <DocumentsPage />}
              {activeTab === 'reports' && <ReportsPage />}
              {activeTab === 'settings' && canAccessSettings && (
                activeGroup ? (
                  <GroupSettingsView group={activeGroup} canManage={canManage} />
                ) : (
                  <div className="bg-[#F4F5F7] min-h-[calc(100vh-48px)] p-4 flex items-center justify-center">
                    <div className="bg-white border border-[#DFE3E8] rounded-[4px] p-6 text-center max-w-sm w-full">
                      <i className="fa-solid fa-sliders text-2xl text-[#9CA3AF] mb-3" />
                      <h3 className="text-sm font-semibold text-[#111827]">{t('common.noGroupTitle')}</h3>
                      <p className="text-[13px] text-[#6B7280] mt-1">
                        {t('common.noGroupSelectDesc')}
                      </p>
                    </div>
                  </div>
                )
              )}
              {activeTab === 'admin' && user.systemRole === 'SUPER_ADMIN' && (
                <AdminManagementView />
              )}
              {activeTab === 'help' && <HelpPage />}
            </PageTransition>
          </Suspense>
        </main>
      </div>

      {/* Mobile Bottom Navigation Bar */}
      <MobileBottomNav
        onOpenMobileSidebar={() => setIsMobileSidebarOpen(true)}
        anomalyCount={anomalyCount}
      />

      {/* Slide-over Activity Feed and Audit Trail Drawer */}
      <Suspense fallback={null}>
        <ActivityFeedDrawer />
      </Suspense>
    </div>
  );
};
