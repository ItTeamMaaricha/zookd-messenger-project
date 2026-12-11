import React from 'react';
import { cn, cva, type VariantProps } from '@/lib/cva';

export const badgeVariants = cva(
  'inline-flex items-center gap-1.5 font-medium transition-colors whitespace-nowrap rounded-full',
  {
    variants: {
      variant: {
        default: 'bg-surface-2 text-foreground border border-border',
        primary: 'bg-primary/15 text-primary border border-primary/35',
        secondary: 'bg-surface-2 text-muted-foreground border border-border',
        success: 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/35',
        warning: 'bg-amber-500/15 text-amber-300 border border-amber-500/35',
        destructive: 'bg-rose-500/15 text-rose-300 border border-rose-500/35',
        info: 'bg-sky-500/15 text-sky-300 border border-sky-500/35',
        violet: 'bg-violet-500/15 text-violet-300 border border-violet-500/35',
        outline: 'bg-transparent text-muted-foreground border border-border',
        soft: 'bg-primary/10 text-primary',
      },
      size: {
        sm: 'px-2 py-0.5 text-[10px] tracking-wide',
        md: 'px-2.5 py-0.5 text-[11px]',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'md',
    },
  }
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {
  dot?: boolean;
  dotPulse?: boolean;
}

export function Badge({ className, variant, size, dot, dotPulse, children, ...props }: BadgeProps) {
  return (
    <span className={cn(badgeVariants({ variant, size }), className)} {...props}>
      {dot && (
        <span
          className={cn(
            'h-1.5 w-1.5 rounded-full bg-current shrink-0',
            dotPulse && 'animate-pulse'
          )}
        />
      )}
      {children}
    </span>
  );
}
