import React, { useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { EASE_CORPORATE, MOTION_DURATION } from '../../utils/motion.js';
import clsx from 'clsx';

export interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title?: React.ReactNode;
  description?: React.ReactNode;
  children: React.ReactNode;
  maxWidth?: 'sm' | 'md' | 'lg' | 'xl' | '2xl' | '4xl';
}

export const Modal: React.FC<ModalProps> = ({
  isOpen,
  onClose,
  title,
  description,
  children,
  maxWidth = 'lg',
}) => {
  useEffect(() => {
    if (!isOpen) return;

    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = originalOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose]);

  const maxWidthClass = {
    sm: 'max-w-sm',
    md: 'max-w-md',
    lg: 'max-w-lg',
    xl: 'max-w-xl',
    '2xl': 'max-w-2xl',
    '4xl': 'max-w-4xl',
  }[maxWidth];

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-hidden">
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: MOTION_DURATION.fast, ease: EASE_CORPORATE }}
            className="fixed inset-0 bg-black/45"
            onClick={onClose}
            aria-hidden="true"
          />

          {/* Dialog Container (Bottom-sheet on mobile, centered dialog on sm+) */}
          <motion.div
            initial={{ opacity: 0, scale: 0.985, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.985, y: 8 }}
            transition={{ duration: MOTION_DURATION.base, ease: EASE_CORPORATE }}
            className={clsx(
              'relative w-full bg-white rounded-t-[10px] sm:rounded-[4px] border-t sm:border border-[#C4CBD4] overflow-hidden z-10 no-gradient shadow-lg flex flex-col max-h-[90dvh] sm:max-h-[88vh]',
              maxWidthClass
            )}
            role="dialog"
            aria-modal="true"
          >
            {/* Header */}
            {title && (
              <div className="px-4 py-3 border-b border-[#DFE3E8] flex items-center justify-between bg-[#F7F8FA] shrink-0">
                <div className="min-w-0 pr-2">
                  <h3 className="text-sm font-semibold text-[#111827] tracking-tight truncate">{title}</h3>
                  {description && <p className="text-xs text-[#6B7280] mt-0.5 truncate">{description}</p>}
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  className="w-9 h-9 sm:w-7 sm:h-7 rounded-[3px] flex items-center justify-center text-[#6B7280] hover:text-[#111827] hover:bg-[#ECEEF2] transition-colors shrink-0"
                  aria-label="Tutup dialog"
                >
                  <i className="fa-solid fa-xmark text-xs" />
                </button>
              </div>
            )}

            {/* Body */}
            <div className="p-4 overflow-y-auto overscroll-contain flex-1 pb-[max(1rem,env(safe-area-inset-bottom,0px))]">
              {children}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
