import React from 'react';
import clsx from 'clsx';

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
  helperText?: string;
  icon?: string;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ label, error, helperText, icon, className, id, ...props }, ref) => {
    const inputId = id || (label ? label.toLowerCase().replace(/\s+/g, '-') : undefined);

    return (
      <div className="w-full">
        {label && (
          <label
            htmlFor={inputId}
            className="block text-[11px] font-semibold text-[#374151] uppercase tracking-[0.03em] mb-1"
          >
            {label}
            {props.required && <span className="text-[#C92A2A] ml-0.5">*</span>}
          </label>
        )}
        <div className="relative">
          {icon && (
            <div className="absolute inset-y-0 left-0 w-8 flex items-center justify-center pointer-events-none text-[#6B7280]">
              <i className={clsx(icon, 'text-[11px]')} />
            </div>
          )}
          <input
            id={inputId}
            ref={ref}
            style={{
              ...(icon ? { paddingLeft: '2rem', paddingInlineStart: '2rem' } : {}),
              ...props.style,
            }}
            className={clsx(
              'w-full input-base',
              icon && '!pl-8 !ps-8',
              error && 'border-[#C92A2A] focus:border-[#C92A2A] focus:ring-[#C92A2A]/12',
              className
            )}
            {...props}
          />
        </div>
        {error ? (
          <p className="text-[11px] text-[#C92A2A] mt-1 flex items-center gap-1">
            <i className="fa-solid fa-circle-exclamation text-[10px]" />
            <span>{error}</span>
          </p>
        ) : helperText ? (
          <p className="text-[11px] text-[#6B7280] mt-1">{helperText}</p>
        ) : null}
      </div>
    );
  }
);

Input.displayName = 'Input';
