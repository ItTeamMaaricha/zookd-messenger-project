import React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils/cn';

export const inputVariants = cva(
  'w-full text-sm text-foreground placeholder:text-muted-foreground transition-colors focus:outline-none disabled:cursor-not-allowed disabled:opacity-50',
  {
    variants: {
      variant: {
        default: 'rounded-md border border-border bg-background px-3.5 py-2.5 focus:border-primary',
        filled: 'rounded-md border border-transparent bg-muted px-3.5 py-2.5 focus:border-primary',
        outlined: 'rounded-md border-2 border-border bg-transparent px-3.5 py-2.5 focus:border-primary',
        underlined: 'rounded-none border-b border-border bg-transparent px-1 py-2.5 focus:border-primary',
      },
      hasError: {
        true: 'border-destructive focus:border-destructive',
        false: '',
      },
    },
    defaultVariants: {
      variant: 'default',
      hasError: false,
    },
  }
);

export interface InputProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'prefix'>,
    VariantProps<typeof inputVariants> {
  leadingIcon?: React.ReactNode;
  trailingIcon?: React.ReactNode;
  errorMessage?: string;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, variant, hasError, errorMessage, leadingIcon, trailingIcon, ...props }, ref) => {
    const isErr = Boolean(hasError || errorMessage);
    return (
      <div className="w-full space-y-1">
        <div className="relative flex items-center">
          {leadingIcon && <span className="absolute left-3 text-muted-foreground pointer-events-none">{leadingIcon}</span>}
          <input
            ref={ref}
            className={cn(
              inputVariants({ variant, hasError: isErr }),
              leadingIcon && 'pl-9',
              trailingIcon && 'pr-9',
              className
            )}
            aria-invalid={isErr || undefined}
            {...props}
          />
          {trailingIcon && <span className="absolute right-3 text-muted-foreground">{trailingIcon}</span>}
        </div>
        {errorMessage && <p className="text-xs text-destructive">{errorMessage}</p>}
      </div>
    );
  }
);

Input.displayName = 'Input';

export interface TextareaProps
  extends React.TextareaHTMLAttributes<HTMLTextAreaElement>,
    VariantProps<typeof inputVariants> {
  errorMessage?: string;
}

export const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ className, variant, hasError, errorMessage, ...props }, ref) => {
    const isErr = Boolean(hasError || errorMessage);
    return (
      <div className="w-full space-y-1">
        <textarea
          ref={ref}
          className={cn(inputVariants({ variant, hasError: isErr }), 'min-h-[110px] resize-y', className)}
          aria-invalid={isErr || undefined}
          {...props}
        />
        {errorMessage && <p className="text-xs text-destructive">{errorMessage}</p>}
      </div>
    );
  }
);

Textarea.displayName = 'Textarea';

export function Label({ className, required, children, ...props }: React.LabelHTMLAttributes<HTMLLabelElement> & { required?: boolean }) {
  return (
    <label className={cn('block text-xs font-medium text-foreground mb-1.5', className)} {...props}>
      {children}
      {required && <span className="text-destructive ml-0.5">*</span>}
    </label>
  );
}
