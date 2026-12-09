import React from 'react';
import { useTranslation } from '../../i18n/index.js';
import clsx from 'clsx';

export const LanguageSwitcher: React.FC<{ className?: string }> = ({ className }) => {
  const { lang, setLanguage } = useTranslation();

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
          'px-1.5 h-full rounded-[2px] font-semibold transition-colors',
          lang === 'id'
            ? 'bg-[#1F2937] text-white'
            : 'text-[#6B7280] hover:text-[#111827]'
        )}
      >
        ID
      </button>
      <button
        type="button"
        onClick={() => setLanguage('en')}
        aria-pressed={lang === 'en'}
        className={clsx(
          'px-1.5 h-full rounded-[2px] font-semibold transition-colors',
          lang === 'en'
            ? 'bg-[#1F2937] text-white'
            : 'text-[#6B7280] hover:text-[#111827]'
        )}
      >
        EN
      </button>
    </div>
  );
};
