import React from 'react';
import { siteConfig } from '@/config/site';

export function BrandMark({ size = 32 }: { size?: number }) {
  return (
    <span className="inline-flex items-center gap-2.5 select-none">
      <svg
        width={size}
        height={size}
        viewBox="0 0 100 100"
        fill="none"
        aria-hidden="true"
        className="shrink-0"
      >
        <rect width="100" height="100" rx="22" className="fill-primary" />
        <path
          d="M50 18C30.1 18 14 33.4 14 52.4c0 6.8 2.1 13.1 5.7 18.5L15 88l18.2-4.8c5.1 2.8 10.8 4.4 16.8 4.4 19.9 0 36-15.4 36-34.4S69.9 18 50 18zm-6.8 21.5h22.3c.9 0 1.7.8 1.7 1.7 0 .4-.2.9-.5 1.2L47 60.1h17.2c.9 0 1.7.8 1.7 1.7s-.8 1.7-1.7 1.7H41.5c-.9 0-1.7-.8-1.7-1.7 0-.4.2-.9.5-1.2l19.7-17.7H43.2c-.9 0-1.7-.8-1.7-1.7s.8-1.7 1.7-1.7z"
          className="fill-primary-foreground"
        />
      </svg>
      <span className="text-base font-bold tracking-tight text-foreground">
        {siteConfig.shortName}
        <span className="font-normal text-muted-foreground ml-1">messenger</span>
      </span>
    </span>
  );
}
