import React from 'react';
import { motion } from 'framer-motion';
import clsx from 'clsx';

export const EASE_CORPORATE = [0.22, 1, 0.36, 1] as const;

export const MOTION_DURATION = {
  fast: 0.12,
  base: 0.16,
  drawer: 0.2,
} as const;

interface MotionBoxProps {
  children: React.ReactNode;
  className?: string;
}

export const PageTransition: React.FC<MotionBoxProps> = ({ children, className }) => (
  <motion.div
    initial={{ opacity: 0, y: 4 }}
    animate={{ opacity: 1, y: 0 }}
    transition={{ duration: MOTION_DURATION.base, ease: EASE_CORPORATE }}
    className={className}
  >
    {children}
  </motion.div>
);

export const SectionFade: React.FC<MotionBoxProps> = ({ children, className }) => (
  <motion.div
    initial={{ opacity: 0, y: 3 }}
    animate={{ opacity: 1, y: 0 }}
    transition={{ duration: MOTION_DURATION.fast, ease: EASE_CORPORATE }}
    className={className}
  >
    {children}
  </motion.div>
);

export const DropdownMotion: React.FC<MotionBoxProps> = ({ children, className }) => (
  <motion.div
    initial={{ opacity: 0, y: -4, scale: 0.985 }}
    animate={{ opacity: 1, y: 0, scale: 1 }}
    exit={{ opacity: 0, y: -4, scale: 0.985 }}
    transition={{ duration: MOTION_DURATION.fast, ease: EASE_CORPORATE }}
    style={{ transformOrigin: 'top left' }}
    className={className}
  >
    {children}
  </motion.div>
);

export const ExpandablePanel: React.FC<MotionBoxProps> = ({ children, className }) => (
  <motion.div
    initial={{ opacity: 0, height: 0 }}
    animate={{ opacity: 1, height: 'auto' }}
    exit={{ opacity: 0, height: 0 }}
    transition={{ duration: MOTION_DURATION.base, ease: EASE_CORPORATE }}
    className={clsx('overflow-hidden', className)}
  >
    {children}
  </motion.div>
);
