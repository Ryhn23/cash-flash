import { create } from 'zustand';
import type { User, FinancialGroup, GroupRole } from '../types/index.js';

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
      if (val && val.trim()) return val.trim();
    } catch {
      // ignore
    }
  }
  return 'Next-Cash';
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
    const clean = name.trim() || 'Next-Cash';
    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        window.localStorage.setItem('nextcash_brand', clean);
      } catch {
        // ignore
      }
    }
    set({ brandName: clean });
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
