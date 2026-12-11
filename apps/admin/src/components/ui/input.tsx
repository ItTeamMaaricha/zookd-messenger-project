'use client';

import React from 'react';
import { cn, cva, type VariantProps } from '@/lib/cva';

export const inputContainerVariants = cva(
  'flex items-center rounded-lg border transition-colors focus-within:border-primary focus-within:ring-1 focus-within:ring-primary/30',
  {
    variants: {
      variant: {
        default: 'border-border bg-surface-2',
        outlined: 'border-border bg-transparent',
        filled: 'border-transparent bg-surface-2 focus-within:bg-card',
      },
      inputSize: {
        sm: 'h-8 text-xs',
        md: 'h-9 text-sm',
        lg: 'h-10 text-sm',
      },
      hasError: {
        true: 'border-destructive/60 focus-within:border-destructive focus-within:ring-destructive/30',
        false: '',
      },
      disabled: {
        true: 'opacity-50 pointer-events-none',
        false: '',
      },
    },
    defaultVariants: {
      variant: 'default',
      inputSize: 'md',
      hasError: false,
      disabled: false,
    },
  }
);

export interface InputProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'size' | 'prefix'>,
    Omit<VariantProps<typeof inputContainerVariants>, 'disabled'> {
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
  prefix?: React.ReactNode;
  suffix?: React.ReactNode;
  containerClassName?: string;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  (
    {
      className,
      containerClassName,
      variant,
      inputSize,
      hasError,
      disabled,
      leftIcon,
      rightIcon,
      prefix,
      suffix,
      ...props
    },
    ref
  ) => {
    return (
      <div
        className={cn(
          inputContainerVariants({
            variant,
            inputSize,
            hasError,
            disabled: Boolean(disabled),
          }),
          containerClassName
        )}
      >
        {prefix && (
          <span className="border-r border-border px-2.5 text-xs font-mono text-muted-foreground select-none shrink-0">
            {prefix}
          </span>
        )}
        {leftIcon && <span className="pl-3 text-muted-foreground shrink-0 flex items-center">{leftIcon}</span>}
        <input
          ref={ref}
          disabled={disabled}
          className={cn(
            'h-full w-full bg-transparent px-3 text-foreground placeholder:text-muted-foreground focus:outline-none',
            Boolean(leftIcon) && 'pl-2',
            Boolean(rightIcon) && 'pr-2',
            className
          )}
          {...props}
        />
        {rightIcon && <span className="pr-3 text-muted-foreground shrink-0 flex items-center">{rightIcon}</span>}
        {suffix && (
          <span className="border-l border-border px-2.5 text-xs text-muted-foreground select-none shrink-0">
            {suffix}
          </span>
        )}
      </div>
    );
  }
);
Input.displayName = 'Input';
