import React from 'react';
import clsx from 'clsx';
import type { DataStatus } from '../../types/index.js';
import { useTranslation } from '../../i18n/index.js';

export interface BadgeProps {
  variant?: 'ok' | 'warning' | 'error' | 'primary' | 'neutral';
  status?: DataStatus;
  children?: React.ReactNode;
  icon?: string;
  className?: string;
  size?: 'sm' | 'md';
}

export const Badge: React.FC<BadgeProps> = ({
  variant,
  status,
  children,
  className,
}) => {
  const { t } = useTranslation();
  let computedVariant = variant || 'neutral';
  let text = children;

  if (status) {
    switch (status) {
      case 'OK':
        computedVariant = 'ok';
        text = text || t('status.OK');
        break;
      case 'VERIFIED_DUPLICATE_OK':
        computedVariant = 'ok';
        text = text || t('status.VERIFIED_DUPLICATE_OK');
        break;
      case 'POTENTIAL_DUPLICATE':
        computedVariant = 'warning';
        text = text || t('status.POTENTIAL_DUPLICATE');
        break;
      case 'INCOMPLETE':
        computedVariant = 'error';
        text = text || t('status.INCOMPLETE');
        break;
    }
  }

  const dotColor = {
    ok: 'bg-[#15803D]',
    warning: 'bg-[#B45309]',
    error: 'bg-[#B91C1C]',
    primary: 'bg-[#1F2937]',
    neutral: 'bg-[#9CA3AF]',
  }[computedVariant];

  const textColor = {
    ok: 'text-[#4B5563]',
    warning: 'text-[#111827] font-medium',
    error: 'text-[#111827] font-medium',
    primary: 'text-[#111827] font-medium',
    neutral: 'text-[#6B7280]',
  }[computedVariant];

  return (
    <span
      className={clsx(
        'inline-flex items-center gap-1.5 text-xs select-none whitespace-nowrap leading-none',
        textColor,
        className
      )}
    >
      <span className={clsx('w-1.5 h-1.5 rounded-full shrink-0', dotColor)} />
      <span>{text}</span>
    </span>
  );
};
