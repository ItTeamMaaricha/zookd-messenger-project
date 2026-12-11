'use client';

import React from 'react';
import { Search } from 'lucide-react';
import { Button, Card, Input } from '@/components/ui';
import { cn } from '@/lib/cva';

export interface FilterBarProps {
  search?: string;
  onSearchChange?: (val: string) => void;
  searchPlaceholder?: string;
  onSubmit?: () => void;
  submitLabel?: string;
  children?: React.ReactNode;
  className?: string;
}

export function FilterBar({
  search,
  onSearchChange,
  searchPlaceholder = 'Search...',
  onSubmit,
  submitLabel = 'Search',
  children,
  className,
}: FilterBarProps) {
  return (
    <Card variant="default" padding="sm" className={cn('bg-surface/90', className)}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit?.();
        }}
        className="flex flex-wrap items-center gap-2.5"
      >
        {onSearchChange !== undefined && (
          <div className="flex flex-1 min-w-[220px] items-center gap-2">
            <Input
              value={search ?? ''}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder={searchPlaceholder}
              leftIcon={<Search className="h-4 w-4" />}
              containerClassName="flex-1"
            />
            {onSubmit && (
              <Button type="submit" size="md">
                {submitLabel}
              </Button>
            )}
          </div>
        )}
        {children && <div className="flex flex-wrap items-center gap-2.5">{children}</div>}
      </form>
    </Card>
  );
}
