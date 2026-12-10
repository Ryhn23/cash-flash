import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { api } from '../api/client.js';
import { EASE_CORPORATE, MOTION_DURATION } from '../utils/motion.js';
import { useAppStore } from '../store/useAppStore.js';
import { Button } from '../components/ui/Button.js';
import { LanguageSwitcher } from '../components/ui/LanguageSwitcher.js';
import { useTranslation } from '../i18n/index.js';
import clsx from 'clsx';

export const LoginPage: React.FC = () => {
  const { setUser, setCsrfToken, brandName, organizationName, loginAppearance } = useAppStore();
  const { t } = useTranslation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const hasBgImage = loginAppearance.bgMode !== 'none' && Boolean(loginAppearance.bgUrl);
  const blurPx = Math.min(24, Math.max(0, loginAppearance.blur ?? 6));
  const overlayOpacity = Math.min(0.85, Math.max(0.2, (loginAppearance.overlay ?? 55) / 100));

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
    <div
      className={clsx(
        'relative min-h-screen flex items-center justify-center py-8 px-4 sm:px-6 lg:px-10 overflow-hidden',
        hasBgImage ? 'bg-[#0B0F19]' : 'bg-[#F4F5F7]'
      )}
    >
      {/* Realistic Financial Atmospheric Backdrop */}
      {hasBgImage && loginAppearance.bgUrl ? (
        <div className="fixed inset-0 z-0 overflow-hidden pointer-events-none select-none" aria-hidden="true">
          <img
            src={loginAppearance.bgUrl}
            alt=""
            className="w-full h-full object-cover login-bg-ambient"
            style={{ filter: `blur(${blurPx}px)` }}
          />
          <div
            className="absolute inset-0 transition-opacity duration-300"
            style={{ backgroundColor: `rgba(11, 15, 25, ${overlayOpacity})` }}
          />
          <div
            className="absolute inset-0"
            style={{
              background:
                'radial-gradient(circle at 22% 28%, rgba(255,255,255,0.08) 0%, rgba(11,15,25,0.42) 70%)',
            }}
          />
        </div>
      ) : (
        <div
          className="fixed inset-0 z-0 pointer-events-none"
          aria-hidden="true"
          style={{
            backgroundImage:
              'radial-gradient(rgba(17, 24, 39, 0.06) 1px, transparent 1px)',
            backgroundSize: '20px 20px',
          }}
        />
      )}

      {/* Executive Two-Column Workspace Entry */}
      <div className="relative z-10 w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
        {/* Left Brand & Capability Showcase (Desktop) */}
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: MOTION_DURATION.drawer, ease: EASE_CORPORATE }}
          className={clsx(
            'hidden lg:flex lg:col-span-6 xl:col-span-7 flex-col space-y-5',
            hasBgImage ? 'text-white' : 'text-[#111827]'
          )}
        >
          <div className="inline-flex items-center gap-2.5 self-start">
            <i className="fa-solid fa-receipt text-base opacity-90" aria-hidden="true" />
            <div className="flex flex-wrap items-baseline gap-2">
              <span className="text-lg font-bold tracking-tight">{brandName}</span>
              {organizationName && (
                <span className="text-sm font-normal opacity-80">
                  {t('brand.forPrefix')} {organizationName}
                </span>
              )}
            </div>
          </div>

          <h2 className="text-3xl font-semibold tracking-tight leading-tight max-w-lg">
            {t('auth.heroTagline')}
          </h2>

          <div
            className={clsx(
              'pt-4 border-t space-y-2.5 max-w-md text-[13px]',
              hasBgImage ? 'border-white/15 text-slate-200' : 'border-[#DFE3E8] text-[#374151]'
            )}
          >
            <div className="flex items-center gap-2.5">
              <i className="fa-solid fa-building-columns text-xs opacity-80 w-4 text-center" aria-hidden="true" />
              <span>{t('auth.featAccounts')}</span>
            </div>
            <div className="flex items-center gap-2.5">
              <i className="fa-solid fa-lock text-xs opacity-80 w-4 text-center" aria-hidden="true" />
              <span>{t('auth.featControl')}</span>
            </div>
            <div className="flex items-center gap-2.5">
              <i className="fa-solid fa-folder-open text-xs opacity-80 w-4 text-center" aria-hidden="true" />
              <span>{t('auth.featVault')}</span>
            </div>
          </div>
        </motion.div>

        {/* Right Frosted-Glass Sign-In Card */}
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: MOTION_DURATION.drawer, ease: EASE_CORPORATE }}
          className="lg:col-span-6 xl:col-span-5 w-full max-w-md mx-auto"
        >
          <div
            className={clsx(
              'rounded-[6px] p-6 sm:p-8 border',
              hasBgImage
                ? 'bg-white/95 backdrop-blur-xl border-white/60 shadow-[0_24px_64px_-12px_rgba(0,0,0,0.5)]'
                : 'bg-white border-[#DFE3E8] shadow-sm'
            )}
          >
            {/* Card Header */}
            <div className="flex items-center justify-between gap-2 pb-4 mb-5 border-b border-[#ECEFF2]">
              <div className="flex items-center gap-2.5 min-w-0">
                <i className="fa-solid fa-receipt text-sm text-[#1F2937] shrink-0" aria-hidden="true" />
                <div className="min-w-0">
                  <h1 className="text-lg font-bold text-[#111827] tracking-tight leading-tight truncate">
                    {brandName}
                  </h1>
                  {organizationName && (
                    <p className="text-xs text-[#6B7280] truncate">
                      {t('brand.forPrefix')} {organizationName}
                    </p>
                  )}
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
                    aria-live="polite"
                    className="p-2.5 bg-[#F7F8FA] border border-[#DFE3E8] text-[#111827] rounded-[3px] text-[13px] flex items-center gap-2"
                  >
                    <i className="fa-solid fa-triangle-exclamation text-[#B91C1C]" aria-hidden="true" />
                    <span>{error}</span>
                  </motion.div>
                )}
              </AnimatePresence>

              <div className="w-full">
                <label
                  htmlFor="login-email"
                  className="block text-xs font-semibold text-[#374151] uppercase tracking-[0.03em] mb-1.5"
                >
                  {t('auth.emailLabel')}
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-[#6B7280]">
                    <i className="fa-regular fa-envelope text-xs" aria-hidden="true" />
                  </div>
                  <input
                    id="login-email"
                    name="email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="nama@nextcash.io"
                    autoComplete="email"
                    autoCorrect="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    enterKeyHint="next"
                    required
                    autoFocus
                    className="w-full input-base h-10 pl-9 pr-3"
                  />
                </div>
              </div>

              <div className="w-full">
                <label
                  htmlFor="login-password"
                  className="block text-xs font-semibold text-[#374151] uppercase tracking-[0.03em] mb-1.5"
                >
                  {t('auth.passwordLabel')}
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-[#6B7280]">
                    <i className="fa-solid fa-lock text-xs" aria-hidden="true" />
                  </div>
                  <input
                    id="login-password"
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    autoComplete="current-password"
                    enterKeyHint="done"
                    required
                    className="w-full input-base h-10 pl-9 pr-10"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? t('auth.hidePassword') : t('auth.showPassword')}
                    className="absolute inset-y-0 right-0 px-3 flex items-center justify-center text-[#6B7280] hover:text-[#111827] transition-colors"
                  >
                    <i
                      className={clsx('text-xs', showPassword ? 'fa-regular fa-eye-slash' : 'fa-regular fa-eye')}
                      aria-hidden="true"
                    />
                  </button>
                </div>
              </div>

              <Button
                type="submit"
                variant="primary"
                size="lg"
                className="w-full mt-2"
                isLoading={isLoading}
                icon="fa-solid fa-arrow-right-to-bracket"
              >
                {t('auth.loginBtn')}
              </Button>
            </form>
          </div>
        </motion.div>
      </div>
    </div>
  );
};
