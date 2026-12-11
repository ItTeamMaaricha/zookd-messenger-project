import React from 'react';
import { cn, cva, type VariantProps } from '@/lib/cva';

export const cardVariants = cva('rounded-xl transition-colors', {
  variants: {
    variant: {
      default: 'border border-border bg-surface',
      outlined: 'border border-border bg-transparent',
      elevated: 'border border-border bg-card shadow-lg',
      flat: 'bg-surface-2',
      interactive: 'border border-border bg-surface hover:border-primary/50 hover:bg-card cursor-pointer',
      compact: 'border border-border bg-surface-2',
    },
    padding: {
      none: '',
      sm: 'p-3.5',
      md: 'p-5',
      lg: 'p-6',
    },
  },
  defaultVariants: {
    variant: 'default',
    padding: 'none',
  },
});

export interface CardProps
  extends React.HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof cardVariants> {}

export function Card({ className, variant, padding, ...props }: CardProps) {
  return <div className={cn(cardVariants({ variant, padding }), className)} {...props} />;
}

export function CardHeader({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn('flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-3.5', className)}
      {...props}
    />
  );
}

export function CardTitle({ className, ...props }: React.HTMLAttributes<HTMLHeadingElement>) {
  return <h3 className={cn('flex items-center gap-2 text-sm font-semibold text-foreground', className)} {...props} />;
}

export function CardDescription({ className, ...props }: React.HTMLAttributes<HTMLParagraphElement>) {
  return <p className={cn('text-xs text-muted-foreground', className)} {...props} />;
}

export function CardContent({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('p-5', className)} {...props} />;
}

export function CardFooter({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn('flex flex-wrap items-center justify-end gap-2 border-t border-border px-5 py-3.5', className)}
      {...props}
    />
  );
}
