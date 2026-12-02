import React from 'react';
import { BRAND_CONFIG } from '@messenger/shared';

export { BRAND_CONFIG };
export const APP_NAME = BRAND_CONFIG.displayName;
export const APP_SHORT_NAME = BRAND_CONFIG.shortName;

export interface BrandLogoProps {
  variant?: 'icon' | 'text' | 'full' | 'stacked';
  size?: 'sm' | 'md' | 'lg' | 'xl' | number;
  className?: string;
  showTagline?: boolean;
  color?: string;
}

/**
 * Zookd Messenger Centralized Brand & Logo Component
 * 
 * Edit this component (or BRAND_CONFIG in @messenger/shared)
 * to change the app name, icon SVG, or brand styling across the entire web application.
 */
export const BrandLogo: React.FC<BrandLogoProps> = ({
  variant = 'full',
  size = 'md',
  className = '',
  showTagline = false,
  color,
}) => {
  // Dimension mapping
  const pixelSize = typeof size === 'number' ? size : {
    sm: 24,
    md: 36,
    lg: 48,
    xl: 64,
  }[size];

  const primaryColor = color || 'rgb(var(--wa-primary-rgb))';
  const secondaryColor = color ? color : 'rgb(var(--wa-primary-light-rgb))';

  // Icon SVG
  const IconSvg = (
    <svg
      width={pixelSize}
      height={pixelSize}
      viewBox={BRAND_CONFIG.logoSvg.viewBox}
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className="shrink-0 transition-transform duration-200"
    >
      <defs>
        <linearGradient id="zookdBrandGrad" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor={primaryColor} />
          <stop offset="100%" stopColor={secondaryColor} />
        </linearGradient>
        <filter id="zookdGlow" x="-10%" y="-10%" width="120%" height="120%">
          <feDropShadow dx="0" dy="2" stdDeviation="3" floodColor="#000000" floodOpacity="0.2" />
        </filter>
      </defs>
      {/* Outer Glow & Shadow Base */}
      <path
        d={BRAND_CONFIG.logoSvg.path}
        fill="url(#zookdBrandGrad)"
        filter="url(#zookdGlow)"
      />
    </svg>
  );

  // Styled Brand Text
  const BrandText = (
    <div className="flex flex-col leading-tight select-none">
      <div className="flex items-center gap-1.5">
        <span className="font-extrabold tracking-tight text-wa-text-primary text-[18px]">
          zookd
        </span>
        <span className="font-light tracking-wide text-wa-green text-[18px]">
          messenger
        </span>
      </div>
      {showTagline && (
        <span className="text-[12px] text-wa-text-secondary font-normal tracking-normal mt-0.5">
          {BRAND_CONFIG.tagline}
        </span>
      )}
    </div>
  );

  if (variant === 'icon') {
    return <div className={`inline-flex items-center justify-center ${className}`}>{IconSvg}</div>;
  }

  if (variant === 'text') {
    return <div className={`inline-flex items-center ${className}`}>{BrandText}</div>;
  }

  if (variant === 'stacked') {
    return (
      <div className={`flex flex-col items-center text-center gap-3 select-none ${className}`}>
        {IconSvg}
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-wa-text-primary flex items-center justify-center gap-1.5">
            <span className="font-extrabold text-wa-text-primary">zookd</span>
            <span className="font-light text-wa-green">messenger</span>
          </h1>
          {showTagline && (
            <p className="text-sm text-wa-text-secondary mt-1 max-w-xs">{BRAND_CONFIG.tagline}</p>
          )}
        </div>
      </div>
    );
  }

  // Default 'full' variant
  return (
    <div className={`inline-flex items-center gap-3 select-none ${className}`}>
      {IconSvg}
      {BrandText}
    </div>
  );
};
