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
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 overflow-y-auto">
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

          {/* Dialog Container */}
          <motion.div
            initial={{ opacity: 0, scale: 0.98, y: 6 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.985, y: 4 }}
            transition={{ duration: MOTION_DURATION.base, ease: EASE_CORPORATE }}
            className={clsx(
              'relative w-full bg-white rounded-[4px] border border-[#C4CBD4] overflow-hidden z-10 no-gradient my-8 shadow-lg',
              maxWidthClass
            )}
            role="dialog"
            aria-modal="true"
          >
            {/* Header */}
            {title && (
              <div className="px-4 py-3 border-b border-[#DFE3E8] flex items-center justify-between bg-[#F7F8FA]">
                <div>
                  <h3 className="text-sm font-semibold text-[#111827] tracking-tight">{title}</h3>
                  {description && <p className="text-xs text-[#6B7280] mt-0.5">{description}</p>}
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  className="w-7 h-7 rounded-[3px] flex items-center justify-center text-[#6B7280] hover:text-[#111827] hover:bg-[#ECEEF2] transition-colors"
                  aria-label="Tutup dialog"
                >
                  <i className="fa-solid fa-xmark text-xs" />
                </button>
              </div>
            )}

            {/* Body */}
            <div className="p-4">{children}</div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
