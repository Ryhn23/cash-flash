import React, { useId } from 'react';
import { motion } from 'framer-motion';
import { useTranslation } from '../../i18n/index.js';
import { EASE_CORPORATE, MOTION_DURATION } from '../../utils/motion.js';
import clsx from 'clsx';

export const LanguageSwitcher: React.FC<{ className?: string }> = ({ className }) => {
  const { lang, setLanguage } = useTranslation();
  const id = useId();

  return (
    <div
      role="group"
      aria-label="Bahasa / Language"
      className={clsx(
        'inline-flex items-center h-7 bg-white p-0.5 rounded-[3px] border border-[#C4CBD4] text-[11px] shrink-0',
        className
      )}
    >
      <button
        type="button"
        onClick={() => setLanguage('id')}
        aria-pressed={lang === 'id'}
        className={clsx(
          'relative px-1.5 h-full rounded-[2px] font-semibold transition-colors',
          lang === 'id'
            ? 'text-white'
            : 'text-[#6B7280] hover:text-[#111827]'
        )}
      >
        {lang === 'id' && (
          <motion.span
            layoutId={`lang-pill-${id}`}
            transition={{ duration: MOTION_DURATION.fast, ease: EASE_CORPORATE }}
            className="absolute inset-0 bg-[#1F2937] rounded-[2px] pointer-events-none"
          />
        )}
        <span className="relative z-10">ID</span>
      </button>
      <button
        type="button"
        onClick={() => setLanguage('en')}
        aria-pressed={lang === 'en'}
        className={clsx(
          'relative px-1.5 h-full rounded-[2px] font-semibold transition-colors',
          lang === 'en'
            ? 'text-white'
            : 'text-[#6B7280] hover:text-[#111827]'
        )}
      >
        {lang === 'en' && (
          <motion.span
            layoutId={`lang-pill-${id}`}
            transition={{ duration: MOTION_DURATION.fast, ease: EASE_CORPORATE }}
            className="absolute inset-0 bg-[#1F2937] rounded-[2px] pointer-events-none"
          />
        )}
        <span className="relative z-10">EN</span>
      </button>
    </div>
  );
};
