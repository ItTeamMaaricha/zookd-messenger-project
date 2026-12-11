import React from 'react';
import { Card } from '@/components/ui';
import { cn } from '@/lib/cva';

export function StatCard({
  title,
  value,
  sub,
  icon: Icon,
  accentClass = 'text-primary',
}: {
  title: string;
  value: React.ReactNode;
  sub?: React.ReactNode;
  icon: React.ComponentType<{ className?: string }>;
  accentClass?: string;
}) {
  return (
    <Card variant="default" padding="md">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-muted-foreground">{title}</span>
        <div className={cn('flex h-8 w-8 items-center justify-center rounded-lg bg-surface-2', accentClass)}>
          <Icon className="h-4 w-4" />
        </div>
      </div>
      <div className="mt-2.5 text-2xl font-bold tracking-tight text-foreground">{value}</div>
      {sub && <div className="mt-1 text-xs text-muted-foreground truncate">{sub}</div>}
    </Card>
  );
}

export function StatisticsGrid({
  children,
  columns = 4,
  className,
}: {
  children: React.ReactNode;
  columns?: 3 | 4;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'grid gap-4',
        columns === 3
          ? 'grid-cols-1 sm:grid-cols-3'
          : 'grid-cols-1 sm:grid-cols-2 xl:grid-cols-4',
        className
      )}
    >
      {children}
    </div>
  );
}
