import React from 'react';
import clsx from 'clsx';

export interface BrandLogoProps {
  size?: number;
  className?: string;
  ariaLabel?: string;
}

/**
 * Bold geometric joined "NC" display monogram:
 * chiseled architectural N paired with a negative-space-linked squircle C.
 */
export const BrandLogo: React.FC<BrandLogoProps> = ({
  size = 24,
  className,
  ariaLabel,
}) => {
  const width = Math.round(size * 1.56);

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 100 64"
      width={width}
      height={size}
      fill="currentColor"
      className={clsx('shrink-0', className)}
      role={ariaLabel ? 'img' : undefined}
      aria-label={ariaLabel}
      aria-hidden={ariaLabel ? undefined : true}
    >
      {/* Chiseled left N */}
      <path d="M 2 4 H 14.5 L 45 38.5 V 56.5 L 14.5 22 V 60 H 2 Z" />
      {/* Bold squircle C completing the right pillar via negative-space channel */}
      <path d="M 65 4 H 83 A 15 15 0 0 1 98 19 V 22 H 85.5 V 21.5 A 5 5 0 0 0 80.5 16.5 H 67.5 A 5 5 0 0 0 62.5 21.5 V 42.5 A 5 5 0 0 0 67.5 47.5 H 80.5 A 5 5 0 0 0 85.5 42.5 V 42 H 98 V 45 A 15 15 0 0 1 83 60 H 65 A 15 15 0 0 1 50 45 V 19 A 15 15 0 0 1 65 4 Z" />
    </svg>
  );
};
