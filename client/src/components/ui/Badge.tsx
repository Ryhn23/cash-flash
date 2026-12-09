import React from 'react';
import clsx from 'clsx';
import type { DataStatus } from '../../types/index.js';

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
  let computedVariant = variant || 'neutral';
  let text = children;

  if (status) {
    switch (status) {
      case 'OK':
        computedVariant = 'ok';
        text = text || 'OK';
        break;
      case 'VERIFIED_DUPLICATE_OK':
        computedVariant = 'ok';
        text = text || 'Verified OK';
        break;
      case 'POTENTIAL_DUPLICATE':
        computedVariant = 'warning';
        text = text || 'Mungkin Dobel';
        break;
      case 'INCOMPLETE':
        computedVariant = 'error';
        text = text || 'Belum Lengkap';
        break;
    }
  }

  const dotColor = {
    ok: 'bg-[#15803D]',
    warning: 'bg-[#D97706]',
    error: 'bg-[#C92A2A]',
    primary: 'bg-[#1F2937]',
    neutral: 'bg-[#9CA3AF]',
  }[computedVariant];

  const textColor = {
    ok: 'text-[#374151]',
    warning: 'text-[#B45309] font-medium',
    error: 'text-[#C92A2A] font-medium',
    primary: 'text-[#111827] font-medium',
    neutral: 'text-[#4B5563]',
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
