'use client';

import React from 'react';
import { cn } from '@/lib/cva';

export interface TabItem {
  id: string;
  label: string;
  count?: number;
  icon?: React.ReactNode;
}

export interface TabsProps {
  items: TabItem[];
  value: string;
  onChange: (id: string) => void;
  variant?: 'pills' | 'underline';
  className?: string;
}

export function Tabs({ items, value, onChange, variant = 'pills', className }: TabsProps) {
  return (
    <div
      role="tablist"
      className={cn(
        variant === 'underline'
          ? 'flex flex-wrap items-center gap-1 border-b border-border'
          : 'flex flex-wrap items-center gap-2',
        className
      )}
    >
      {items.map((item) => {
        const active = value === item.id;
        return (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(item.id)}
            className={cn(
              'inline-flex items-center gap-2 text-xs font-semibold transition-colors',
              variant === 'pills'
                ? cn(
                    'rounded-lg px-3.5 py-2',
                    active
                      ? 'bg-primary text-primary-foreground'
                      : 'border border-border bg-surface text-muted-foreground hover:text-foreground hover:bg-card'
                  )
                : cn(
                    'border-b-2 px-3.5 py-2.5 -mb-px',
                    active
                      ? 'border-primary text-primary'
                      : 'border-transparent text-muted-foreground hover:text-foreground'
                  )
            )}
          >
            {item.icon}
            <span>{item.label}</span>
            {item.count !== undefined && (
              <span
                className={cn(
                  'rounded-full px-1.5 py-0.5 text-[10px] font-bold leading-none',
                  variant === 'pills' && active
                    ? 'bg-black/20 text-primary-foreground'
                    : 'bg-surface-2 text-foreground'
                )}
              >
                {item.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
