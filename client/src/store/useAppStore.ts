import { create } from 'zustand';
import type { User, FinancialGroup, GroupRole } from '../types/index.js';

export interface LoginAppearance {
  bgMode: 'default' | 'custom' | 'none';
  bgUrl: string | null;
  blur: number;
  overlay: number;
}

const DEFAULT_LOGIN_APPEARANCE: LoginAppearance = {
  bgMode: 'default',
  bgUrl: '/images/login-bg.jpg',
  blur: 6,
  overlay: 55,
};

interface AppState {
  user: User | null;
  csrfToken: string | null;
  activeGroup: FinancialGroup | null;
  activeGroupRole: GroupRole;
  activeTab: 'dashboard' | 'ledger' | 'documents' | 'reports' | 'settings' | 'admin' | 'help';
  isActivityDrawerOpen: boolean;
  isSidebarVisible: boolean;
  language: 'id' | 'en';
  brandName: string;
  organizationName: string;
  loginAppearance: LoginAppearance;
  
  setUser: (user: User | null) => void;
  setCsrfToken: (token: string | null) => void;
  setActiveGroup: (group: FinancialGroup | null) => void;
  setActiveTab: (tab: 'dashboard' | 'ledger' | 'documents' | 'reports' | 'settings' | 'admin' | 'help') => void;
  toggleActivityDrawer: () => void;
  setActivityDrawerOpen: (open: boolean) => void;
  toggleSidebar: () => void;
  setSidebarVisible: (visible: boolean) => void;
  setLanguage: (lang: 'id' | 'en') => void;
  setBrandName: (name: string) => void;
  setOrganizationName: (name: string) => void;
  setLoginAppearance: (appearance: LoginAppearance) => void;
  logout: () => void;
}

const getStoredBool = (key: string, defaultValue: boolean): boolean => {
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      const val = window.localStorage.getItem(key);
      if (val !== null) return val === 'true';
    } catch {
      // ignore
    }
  }
  return defaultValue;
};

const setStoredBool = (key: string, value: boolean) => {
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(key, String(value));
    } catch {
      // ignore
    }
  }
};

const getStoredLang = (): 'id' | 'en' => {
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      const val = window.localStorage.getItem('nextcash_lang');
      if (val === 'en' || val === 'id') return val;
    } catch {
      // ignore
    }
  }
  return 'id';
};

const getStoredBrand = (): string => {
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      const val = window.localStorage.getItem('nextcash_brand');
      if (val && val.trim() && val.trim() !== 'Next-Cash' && val.trim() !== 'CashNext') return val.trim();
    } catch {
      // ignore
    }
  }
  return 'NextCash';
};

const getStoredOrg = (): string => {
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      const val = window.localStorage.getItem('nextcash_org');
      if (val) return val.trim();
    } catch {
      // ignore
    }
  }
  return '';
};

const getStoredLoginAppearance = (): LoginAppearance => {
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      const raw = window.localStorage.getItem('cashnext_login_appearance');
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<LoginAppearance>;
        if (parsed && (parsed.bgMode === 'default' || parsed.bgMode === 'custom' || parsed.bgMode === 'none')) {
          return {
            bgMode: parsed.bgMode,
            bgUrl: parsed.bgUrl ?? DEFAULT_LOGIN_APPEARANCE.bgUrl,
            blur: typeof parsed.blur === 'number' ? parsed.blur : DEFAULT_LOGIN_APPEARANCE.blur,
            overlay: typeof parsed.overlay === 'number' ? parsed.overlay : DEFAULT_LOGIN_APPEARANCE.overlay,
          };
        }
      }
    } catch {
      // ignore
    }
  }
  return DEFAULT_LOGIN_APPEARANCE;
};

export const useAppStore = create<AppState>((set) => ({
  user: null,
  csrfToken: null,
  activeGroup: null,
  activeGroupRole: 'VIEWER',
  activeTab: 'dashboard',
  isActivityDrawerOpen: false,
  isSidebarVisible: getStoredBool('nextcash_sidebar', true),
  language: getStoredLang(),
  brandName: getStoredBrand(),
  organizationName: getStoredOrg(),
  loginAppearance: getStoredLoginAppearance(),

  setUser: (user) => set({ user }),
  setCsrfToken: (csrfToken) => set({ csrfToken }),
  setActiveGroup: (group) =>
    set({
      activeGroup: group,
      activeGroupRole: group?.userRole || 'VIEWER',
    }),
  setActiveTab: (activeTab) => set({ activeTab }),
  toggleActivityDrawer: () =>
    set((state) => ({ isActivityDrawerOpen: !state.isActivityDrawerOpen })),
  setActivityDrawerOpen: (open) => set({ isActivityDrawerOpen: open }),

  toggleSidebar: () =>
    set((state) => {
      const next = !state.isSidebarVisible;
      setStoredBool('nextcash_sidebar', next);
      return { isSidebarVisible: next };
    }),

  setSidebarVisible: (visible) => {
    setStoredBool('nextcash_sidebar', visible);
    set({ isSidebarVisible: visible });
  },

  setLanguage: (language) => {
    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        window.localStorage.setItem('nextcash_lang', language);
      } catch {
        // ignore
      }
    }
    set({ language });
  },

  setBrandName: (name) => {
    const clean = name.trim() || 'NextCash';
    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        window.localStorage.setItem('nextcash_brand', clean);
      } catch {
        // ignore
      }
    }
    set({ brandName: clean });
  },

  setOrganizationName: (name) => {
    const clean = name.trim();
    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        window.localStorage.setItem('nextcash_org', clean);
      } catch {
        // ignore
      }
    }
    set({ organizationName: clean });
  },

  setLoginAppearance: (loginAppearance) => {
    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        window.localStorage.setItem('cashnext_login_appearance', JSON.stringify(loginAppearance));
      } catch {
        // ignore
      }
    }
    set({ loginAppearance });
  },

  logout: () =>
    set({
      user: null,
      csrfToken: null,
      activeGroup: null,
      activeGroupRole: 'VIEWER',
      activeTab: 'dashboard',
    }),
}));
