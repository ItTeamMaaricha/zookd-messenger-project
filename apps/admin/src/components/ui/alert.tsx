'use client';

import React from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';
import { cn, cva, type VariantProps } from '@/lib/cva';

export const alertVariants = cva(
  'flex items-start justify-between gap-3 rounded-xl border px-4 py-3 text-xs transition-colors',
  {
    variants: {
      variant: {
        default: 'border-border bg-surface text-foreground',
        success: 'border-primary/40 bg-primary/10 text-emerald-200',
        warning: 'border-amber-500/40 bg-amber-500/10 text-amber-200',
        destructive: 'border-rose-500/40 bg-rose-500/10 text-rose-200',
        info: 'border-sky-500/40 bg-sky-500/10 text-sky-200',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  }
);

const ICONS = {
  default: Info,
  success: CheckCircle2,
  warning: AlertTriangle,
  destructive: AlertCircle,
  info: Info,
};

export interface AlertProps
  extends React.HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof alertVariants> {
  title?: string;
  onClose?: () => void;
}

export function Alert({ className, variant = 'default', title, onClose, children, ...props }: AlertProps) {
  const Icon = ICONS[variant || 'default'];
  return (
    <div role="alert" className={cn(alertVariants({ variant }), className)} {...props}>
      <div className="flex items-start gap-2.5 min-w-0">
        <Icon className="h-4 w-4 shrink-0 mt-0.5 opacity-90" />
        <div className="min-w-0 space-y-0.5">
          {title && <div className="font-semibold text-foreground">{title}</div>}
          <div className="leading-relaxed">{children}</div>
        </div>
      </div>
      {onClose && (
        <button
          type="button"
          onClick={onClose}
          aria-label="Dismiss alert"
          className="rounded-md p-0.5 opacity-70 hover:opacity-100 transition-opacity shrink-0"
        >
          <X className="h-4 w-4" />
        </button>
      )}
    </div>
  );
}
