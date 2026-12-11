'use client';

import React from 'react';
import Link from 'next/link';
import { Loader2 } from 'lucide-react';
import { cn, cva, type VariantProps } from '@/lib/cva';

export const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-canvas disabled:pointer-events-none disabled:opacity-45 select-none whitespace-nowrap',
  {
    variants: {
      variant: {
        primary: 'bg-primary text-primary-foreground font-semibold hover:bg-primary-hover',
        secondary: 'border border-border bg-surface-2 text-foreground hover:bg-zookd-hover',
        outline: 'border border-border bg-transparent text-foreground hover:bg-surface-2',
        ghost: 'bg-transparent text-muted-foreground hover:bg-surface-2 hover:text-foreground',
        destructive:
          'border border-destructive/40 bg-destructive/10 text-rose-300 hover:bg-destructive/20 hover:border-destructive/60',
        soft: 'bg-primary/15 text-primary border border-primary/30 hover:bg-primary/25',
        link: 'bg-transparent text-primary underline-offset-4 hover:underline p-0 h-auto',
        icon: 'border border-border bg-transparent text-muted-foreground hover:bg-surface-2 hover:text-foreground',
      },
      size: {
        xs: 'h-7 px-2.5 text-[11px] rounded-md',
        sm: 'h-8 px-3 text-xs rounded-md',
        md: 'h-9 px-4 text-xs rounded-lg',
        lg: 'h-10 px-5 text-sm rounded-lg',
        icon: 'h-8 w-8 p-0 rounded-lg',
      },
      fullWidth: {
        true: 'w-full',
        false: '',
      },
    },
    defaultVariants: {
      variant: 'primary',
      size: 'md',
      fullWidth: false,
    },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  loading?: boolean;
  href?: string;
  external?: boolean;
  download?: boolean | string;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  (
    { className, variant, size, fullWidth, loading, disabled, href, external, download, children, type = 'button', ...props },
    ref
  ) => {
    const classes = cn(buttonVariants({ variant, size, fullWidth }), className);

    if (href) {
      if (external || download !== undefined) {
        return (
          <a
            href={href}
            target={external ? '_blank' : undefined}
            rel={external ? 'noopener noreferrer' : undefined}
            download={download}
            className={classes}
          >
            {children}
          </a>
        );
      }
      return (
        <Link href={href} className={classes}>
          {children}
        </Link>
      );
    }

    return (
      <button ref={ref} type={type} className={classes} disabled={disabled || loading} {...props}>
        {loading && <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" aria-hidden="true" />}
        {children}
      </button>
    );
  }
);
Button.displayName = 'Button';
