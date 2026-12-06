'use client';

import React from 'react';
import { BRAND_CONFIG } from '@/lib/brand';

export function ZookdAdminLogo({ size = 36 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox={BRAND_CONFIG.logoSvg.viewBox}
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-label={BRAND_CONFIG.displayName}
    >
      <defs>
        <linearGradient id="zookdAdminGrad" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor={BRAND_CONFIG.colors.primaryLight} />
          <stop offset="100%" stopColor={BRAND_CONFIG.colors.primary} />
        </linearGradient>
      </defs>
      <path d={BRAND_CONFIG.logoSvg.path} fill="url(#zookdAdminGrad)" />
    </svg>
  );
}
