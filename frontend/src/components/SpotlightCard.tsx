'use client';

import type { ReactNode } from 'react';

interface SpotlightCardProps {
  children?: ReactNode;
  className?: string;
  onClick?: () => void;
  'aria-label'?: string;
  'data-bento-reveal'?: boolean;
}

/**
 * Clean Editorial Sports Studio card (FotMob / Apple Sports aesthetic):
 * Flat matte charcoal surface, crisp hairline border, zero neon cursor sheen.
 */
export function SpotlightCard({
  children,
  className = '',
  onClick,
  ...rest
}: SpotlightCardProps) {
  return (
    <div
      onClick={onClick}
      className={`rounded-bento bg-[#15171C] border border-white/[0.08] transition-colors duration-200 ${
        onClick ? 'cursor-pointer hover:border-white/[0.16] hover:bg-[#191C22]' : ''
      } ${className}`}
      {...rest}
    >
      {children}
    </div>
  );
}
