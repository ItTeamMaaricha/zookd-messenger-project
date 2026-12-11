'use client';

import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { cn } from '@/lib/cva';
import { Button } from './button';
import { Field } from './field';
import { Input } from './input';

const SIZE_MAP = {
  sm: 'max-w-md',
  md: 'max-w-lg',
  lg: 'max-w-2xl',
  xl: 'max-w-4xl',
};

export interface DialogProps {
  open: boolean;
  onClose: () => void;
  title: React.ReactNode;
  description?: React.ReactNode;
  size?: keyof typeof SIZE_MAP;
  footer?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}

export function Dialog({
  open,
  onClose,
  title,
  description,
  size = 'md',
  footer,
  children,
  className,
}: DialogProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      role="dialog"
      aria-modal="true"
      onClick={onClose}
    >
      <div
        className={cn(
          'flex max-h-[88vh] w-full flex-col overflow-hidden rounded-2xl border border-border bg-surface shadow-2xl',
          SIZE_MAP[size],
          className
        )}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-border bg-card px-5 py-4 shrink-0">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-foreground flex items-center gap-2">{title}</h2>
            {description && <p className="mt-0.5 text-xs text-muted-foreground truncate">{description}</p>}
          </div>
          <Button variant="ghost" size="icon" onClick={onClose} aria-label="Close dialog">
            <X className="h-4 w-4" />
          </Button>
        </div>

        <div className="flex-1 overflow-y-auto p-5">{children}</div>

        {footer && (
          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border bg-card/60 px-5 py-3.5 shrink-0">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}

export interface ConfirmDialogProps {
  open: boolean;
  onClose: () => void;
  onConfirm: (inputValue?: string) => Promise<void> | void;
  title: string;
  description: string;
  confirmLabel?: string;
  confirmVariant?: 'primary' | 'destructive';
  /** Optional text prompt (e.g. reason input) */
  promptLabel?: string;
  promptPlaceholder?: string;
  defaultPromptValue?: string;
  /** Optional exact phrase required to enable confirmation (e.g. DELETE) */
  requireExactText?: string;
}

export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  description,
  confirmLabel = 'Confirm',
  confirmVariant = 'destructive',
  promptLabel,
  promptPlaceholder,
  defaultPromptValue = '',
  requireExactText,
}: ConfirmDialogProps) {
  const [inputVal, setInputVal] = useState(defaultPromptValue);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) {
      setInputVal(requireExactText ? '' : defaultPromptValue);
      setBusy(false);
    }
  }, [open, defaultPromptValue, requireExactText]);

  const canConfirm = requireExactText ? inputVal.trim() === requireExactText : true;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canConfirm || busy) return;
    setBusy(true);
    try {
      await onConfirm(inputVal.trim());
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={title}
      size="sm"
      footer={
        <>
          <Button variant="outline" size="sm" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button
            variant={confirmVariant}
            size="sm"
            loading={busy}
            disabled={!canConfirm}
            onClick={handleSubmit}
          >
            {confirmLabel}
          </Button>
        </>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <p className="text-xs leading-relaxed text-muted-foreground">{description}</p>
        {(promptLabel || requireExactText) && (
          <Field
            label={
              promptLabel ||
              `Type "${requireExactText}" to confirm`
            }
            required={Boolean(requireExactText)}
          >
            <Input
              autoFocus
              value={inputVal}
              onChange={(e) => setInputVal(e.target.value)}
              placeholder={promptPlaceholder || (requireExactText ? requireExactText : 'Enter details...')}
            />
          </Field>
        )}
      </form>
    </Dialog>
  );
}
