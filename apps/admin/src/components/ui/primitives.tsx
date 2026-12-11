'use client';

import React from 'react';
import Link from 'next/link';
import { ChevronDown, ChevronRight, Inbox, Loader2 } from 'lucide-react';
import { cn, cva, type VariantProps } from '@/lib/cva';

/* ---------------- SELECT ---------------- */

export interface SelectProps extends Omit<React.SelectHTMLAttributes<HTMLSelectElement>, 'size'> {
  selectSize?: 'sm' | 'md' | 'lg';
  hasError?: boolean;
  containerClassName?: string;
}

export const Select = React.forwardRef<HTMLSelectElement, SelectProps>(
  ({ className, containerClassName, selectSize = 'md', hasError, children, ...props }, ref) => {
    const heightClass = selectSize === 'sm' ? 'h-8 text-xs' : selectSize === 'lg' ? 'h-10 text-sm' : 'h-9 text-sm';
    return (
      <div className={cn('relative inline-flex items-center', containerClassName)}>
        <select
          ref={ref}
          className={cn(
            'w-full appearance-none rounded-lg border border-border bg-surface-2 pl-3 pr-8 text-foreground transition-colors focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary/30 disabled:opacity-45',
            heightClass,
            hasError && 'border-destructive/60 focus:border-destructive',
            className
          )}
          {...props}
        >
          {children}
        </select>
        <ChevronDown className="pointer-events-none absolute right-2.5 h-3.5 w-3.5 text-muted-foreground" />
      </div>
    );
  }
);
Select.displayName = 'Select';

/* ---------------- TEXTAREA ---------------- */

export interface TextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  hasError?: boolean;
}

export const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ className, hasError, ...props }, ref) => (
    <textarea
      ref={ref}
      className={cn(
        'w-full rounded-lg border border-border bg-surface-2 px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground transition-colors focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary/30 disabled:opacity-45',
        hasError && 'border-destructive/60 focus:border-destructive',
        className
      )}
      {...props}
    />
  )
);
Textarea.displayName = 'Textarea';

/* ---------------- SWITCH ---------------- */

export function Switch({
  checked,
  onCheckedChange,
  disabled,
  label,
}: {
  checked: boolean;
  onCheckedChange: (next: boolean) => void;
  disabled?: boolean;
  label?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onCheckedChange(!checked)}
      className={cn(
        'relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border border-transparent transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-45',
        checked ? 'bg-primary' : 'bg-surface-2 border-border'
      )}
    >
      <span
        className={cn(
          'pointer-events-none inline-block h-3.5 w-3.5 rounded-full bg-white transition-transform',
          checked ? 'translate-x-4' : 'translate-x-0.5'
        )}
      />
    </button>
  );
}

/* ---------------- PROGRESS ---------------- */

export function Progress({
  value,
  max = 100,
  tone = 'primary',
  className,
}: {
  value: number;
  max?: number;
  tone?: 'primary' | 'warning' | 'destructive';
  className?: string;
}) {
  const pct = max > 0 ? Math.min(100, Math.max(0, (value / max) * 100)) : 100;
  const barColor =
    tone === 'destructive' ? 'bg-rose-500' : tone === 'warning' ? 'bg-amber-500' : 'bg-primary';
  return (
    <div className={cn('h-1.5 w-full overflow-hidden rounded-full bg-canvas', className)}>
      <div className={cn('h-full transition-all duration-300', barColor)} style={{ width: `${pct}%` }} />
    </div>
  );
}

/* ---------------- SKELETON & SPINNER ---------------- */

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn('animate-pulse rounded-md bg-surface-2', className)} />;
}

export function Spinner({ size = 'md', className }: { size?: 'sm' | 'md' | 'lg'; className?: string }) {
  const s = size === 'sm' ? 'h-4 w-4' : size === 'lg' ? 'h-6 w-6' : 'h-5 w-5';
  return <Loader2 className={cn('animate-spin text-primary', s, className)} aria-hidden="true" />;
}

/* ---------------- EMPTY STATE ---------------- */

export function EmptyState({
  icon: Icon = Inbox,
  title,
  description,
  action,
  className,
}: {
  icon?: React.ComponentType<{ className?: string }>;
  title: string;
  description?: string;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('flex flex-col items-center justify-center px-4 py-10 text-center', className)}>
      <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-full border border-border bg-surface-2 text-muted-foreground">
        <Icon className="h-5 w-5" />
      </div>
      <div className="text-sm font-medium text-foreground">{title}</div>
      {description && <p className="mt-1 max-w-sm text-xs text-muted-foreground">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

/* ---------------- AVATAR ---------------- */

const avatarVariants = cva(
  'inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-surface-2 font-semibold text-foreground border border-border select-none',
  {
    variants: {
      size: {
        sm: 'h-7 w-7 text-[11px]',
        md: 'h-9 w-9 text-xs',
        lg: 'h-11 w-11 text-sm',
      },
    },
    defaultVariants: {
      size: 'md',
    },
  }
);

export function Avatar({
  src,
  name,
  size,
  className,
}: {
  src?: string | null;
  name?: string | null;
  className?: string;
} & VariantProps<typeof avatarVariants>) {
  const initial = (name || 'U').trim()[0]?.toUpperCase() || 'U';
  return (
    <span className={cn(avatarVariants({ size }), className)}>
      {src ? <img src={src} alt={name || 'Avatar'} className="h-full w-full object-cover" /> : initial}
    </span>
  );
}

/* ---------------- BREADCRUMB ---------------- */

export interface BreadcrumbItem {
  label: string;
  href?: string;
}

export function Breadcrumb({ items, className }: { items: BreadcrumbItem[]; className?: string }) {
  return (
    <nav aria-label="Breadcrumb" className={cn('flex items-center gap-1.5 text-[11px] text-muted-foreground', className)}>
      {items.map((item, idx) => {
        const isLast = idx === items.length - 1;
        return (
          <React.Fragment key={`${item.label}-${idx}`}>
            {idx > 0 && <ChevronRight className="h-3 w-3 shrink-0 opacity-60" />}
            {item.href && !isLast ? (
              <Link href={item.href} className="hover:text-foreground transition-colors truncate">
                {item.label}
              </Link>
            ) : (
              <span className={cn('truncate', isLast && 'text-foreground font-medium')}>{item.label}</span>
            )}
          </React.Fragment>
        );
      })}
    </nav>
  );
}

/* ---------------- INFO TILE (KEY / VALUE) ---------------- */

export function InfoTile({
  label,
  value,
  tone = 'default',
  mono = false,
  className,
}: {
  label: string;
  value: React.ReactNode;
  tone?: 'default' | 'success' | 'warning' | 'destructive';
  mono?: boolean;
  className?: string;
}) {
  const toneClass =
    tone === 'success'
      ? 'text-emerald-400'
      : tone === 'warning'
        ? 'text-amber-400'
        : tone === 'destructive'
          ? 'text-rose-400'
          : 'text-foreground';
  return (
    <div className={cn('rounded-lg border border-border/60 bg-surface-2 px-3 py-2', className)}>
      <div className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">{label}</div>
      <div className={cn('mt-0.5 text-xs font-medium truncate', toneClass, mono && 'font-mono')}>{value}</div>
    </div>
  );
}

/* ---------------- SEPARATOR ---------------- */

export function Separator({ className }: { className?: string }) {
  return <div className={cn('h-px w-full bg-border', className)} />;
}
