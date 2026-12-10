import React from 'react';
import clsx from 'clsx';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'danger' | 'outline' | 'ghost';
  size?: 'sm' | 'md' | 'lg';
  isLoading?: boolean;
  icon?: string;
}

export const Button: React.FC<ButtonProps> = ({
  children,
  variant = 'primary',
  size = 'md',
  isLoading = false,
  icon,
  className,
  disabled,
  ...props
}) => {
  const baseClasses =
    'inline-flex items-center justify-center font-medium rounded-[3px] transition-[color,background-color,border-color,box-shadow,transform] duration-150 ease-out active:scale-[0.985] motion-reduce:active:scale-100 select-none no-gradient focus:outline-none disabled:opacity-50 disabled:cursor-not-allowed disabled:active:scale-100 whitespace-nowrap';

  const sizeClasses = {
    sm: 'h-8 text-[13px] px-3 gap-1.5',
    md: 'h-9 text-[13.5px] px-3.5 gap-2',
    lg: 'h-10 text-sm px-4 gap-2 font-semibold',
  }[size];

  const variantClasses = {
    primary:
      'bg-[#1F2937] text-white border border-[#1F2937] hover:bg-[#111827] hover:border-[#111827] focus-visible:ring-2 focus-visible:ring-[#1F2937]/20',
    secondary:
      'bg-white text-[#1F2937] border border-[#C4CBD4] hover:bg-[#F7F8FA] hover:border-[#9CA3AF] focus-visible:ring-2 focus-visible:ring-[#1F2937]/10',
    danger:
      'bg-[#C92A2A] text-white border border-[#C92A2A] hover:bg-[#A61E1E] hover:border-[#A61E1E] focus-visible:ring-2 focus-visible:ring-rose-200',
    outline:
      'bg-white text-[#1F2937] border border-[#C4CBD4] hover:bg-[#F7F8FA] hover:border-[#9CA3AF] focus-visible:ring-2 focus-visible:ring-[#1F2937]/10',
    ghost:
      'bg-transparent text-[#4B5563] border border-transparent hover:bg-[#ECEEF2] hover:text-[#111827]',
  }[variant];

  return (
    <button
      className={clsx(baseClasses, sizeClasses, variantClasses, className)}
      disabled={disabled || isLoading}
      {...props}
    >
      {isLoading ? (
        <i className="fa-solid fa-circle-notch fa-spin text-current text-xs" />
      ) : icon ? (
        <i className={clsx(icon, 'text-current text-xs')} />
      ) : null}
      {children}
    </button>
  );
};
