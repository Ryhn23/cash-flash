import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { api } from '../api/client.js';
import { EASE_CORPORATE, MOTION_DURATION } from '../utils/motion.js';
import { useAppStore } from '../store/useAppStore.js';
import { Button } from '../components/ui/Button.js';
import { Input } from '../components/ui/Input.js';
import { LanguageSwitcher } from '../components/ui/LanguageSwitcher.js';
import { useTranslation } from '../i18n/index.js';

export const LoginPage: React.FC = () => {
  const { setUser, setCsrfToken, brandName } = useAppStore();
  const { t } = useTranslation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setError(null);

    try {
      const res = await api.post<{ success: boolean; user: any; csrfToken: string }>(
        '/api/auth/login',
        { email, password }
      );
      setUser(res.user);
      setCsrfToken(res.csrfToken);
    } catch (err: any) {
      setError(err.message || t('auth.invalidCredentials'));
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F7F8FA] flex flex-col justify-center py-12 px-4 sm:px-6 lg:px-8 no-gradient">
      <motion.div
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: MOTION_DURATION.drawer, ease: EASE_CORPORATE }}
        className="sm:mx-auto sm:w-full sm:max-w-sm"
      >
        <div className="bg-white py-7 px-6 border border-[#DFE3E8] rounded-[4px] sm:px-8">
          {/* Brand Header */}
          <div className="flex items-center justify-between gap-2 pb-5 mb-5 border-b border-[#ECEFF2]">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-[3px] bg-[#1F2937] text-white flex items-center justify-center shrink-0">
                <i className="fa-solid fa-receipt text-sm" />
              </div>
              <div>
                <h1 className="text-base font-bold text-[#111827] tracking-tight leading-tight">
                  {brandName}
                </h1>
                <p className="text-[11px] text-[#6B7280]">
                  {t('auth.subtitle')}
                </p>
              </div>
            </div>
            <LanguageSwitcher />
          </div>

          <form className="space-y-4" onSubmit={handleLogin}>
            <AnimatePresence>
              {error && (
                <motion.div
                  initial={{ opacity: 0, y: -3 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -3 }}
                  transition={{ duration: MOTION_DURATION.fast, ease: EASE_CORPORATE }}
                  role="alert"
                  className="p-2.5 bg-[#F7F8FA] border border-[#DFE3E8] text-[#111827] rounded-[3px] text-xs flex items-center gap-2"
                >
                  <i className="fa-solid fa-triangle-exclamation text-[#B91C1C]" />
                  <span>{error}</span>
                </motion.div>
              )}
            </AnimatePresence>

            <Input
              label={t('auth.emailLabel')}
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="nama@nextcash.io"
              required
              autoFocus
              icon="fa-regular fa-envelope"
            />

            <Input
              label={t('auth.passwordLabel')}
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              required
              icon="fa-solid fa-lock"
            />

            <Button
              type="submit"
              variant="primary"
              className="w-full mt-2"
              isLoading={isLoading}
              icon="fa-solid fa-arrow-right-to-bracket"
            >
              {t('auth.loginBtn')}
            </Button>
          </form>
        </div>

        <p className="mt-4 text-center text-[11px] text-[#6B7280] inline-flex items-center justify-center gap-1 w-full">
          <span>{t('footer.madePrefix')}</span>
          <i className="fa-solid fa-heart text-[10px] text-[#C92A2A]" aria-label="love" />
          <span>{t('footer.madeSuffix')}</span>
        </p>
      </motion.div>
    </div>
  );
};
