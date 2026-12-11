'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Check, Monitor, Moon, Palette, Sun } from 'lucide-react';
import { useWebsiteTheme } from '@/context/ThemeContext';
import { Button } from '@/components/ui';
import { cn } from '@/lib/utils/cn';

export function ThemeControls({ compact = false }: { compact?: boolean }) {
  const { themeMode, primaryColor, colorOptions, setThemeMode, setPrimaryColor } = useWebsiteTheme();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [open]);

  if (compact) {
    return (
      <div className="space-y-2.5 pt-2 border-t border-border">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-muted-foreground">Appearance</span>
          <div className="flex items-center gap-1">
            {(
              [
                { id: 'SYSTEM', label: 'System', Icon: Monitor },
                { id: 'LIGHT', label: 'Light', Icon: Sun },
                { id: 'DARK', label: 'Dark', Icon: Moon },
              ] as const
            ).map(({ id, label, Icon }) => (
              <Button
                key={id}
                variant={themeMode === id ? 'secondary' : 'ghost'}
                size="sm"
                onClick={() => setThemeMode(id)}
                aria-label={`Theme: ${label}`}
                title={label}
              >
                <Icon className="h-4 w-4" />
              </Button>
            ))}
          </div>
        </div>
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-muted-foreground">Accent Color</span>
          <div className="flex flex-wrap items-center justify-end gap-1.5 max-w-[180px]">
            {colorOptions.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setPrimaryColor(c.id)}
                aria-label={c.label}
                title={c.label}
                className={cn(
                  'h-5 w-5 rounded-full border transition-transform flex items-center justify-center text-white',
                  primaryColor === c.id ? 'scale-110 ring-2 ring-primary ring-offset-2 ring-offset-background' : 'border-border'
                )}
                style={{ backgroundColor: c.primary }}
              >
                {primaryColor === c.id && <Check className="h-3 w-3 stroke-[3]" />}
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div ref={containerRef} className="relative">
      <Button
        variant="ghost"
        size="sm"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-label="Appearance & theme settings"
        title="Appearance & theme"
      >
        <Palette className="h-4 w-4 text-primary" />
        <span className="sr-only">Theme &amp; Colors</span>
      </Button>

      {open && (
        <div className="absolute right-0 mt-2 w-60 rounded-xl border border-border bg-card p-3 shadow-lg z-50 space-y-3">
          <div className="space-y-1.5">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Theme Mode
            </div>
            <div className="grid grid-cols-3 gap-1">
              {(
                [
                  { id: 'SYSTEM', label: 'System', Icon: Monitor },
                  { id: 'LIGHT', label: 'Light', Icon: Sun },
                  { id: 'DARK', label: 'Dark', Icon: Moon },
                ] as const
              ).map(({ id, label, Icon }) => (
                <Button
                  key={id}
                  variant={themeMode === id ? 'primary' : 'outline'}
                  size="sm"
                  className="px-2"
                  onClick={() => setThemeMode(id)}
                  aria-label={`${label} theme mode`}
                  title={label}
                >
                  <Icon className="h-4 w-4" />
                </Button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Brand Accent
            </div>
            <div className="grid grid-cols-6 gap-1.5">
              {colorOptions.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setPrimaryColor(c.id)}
                  aria-label={c.label}
                  title={c.label}
                  className={cn(
                    'h-7 w-7 rounded-full border transition-transform flex items-center justify-center text-white',
                    primaryColor === c.id ? 'scale-110 ring-2 ring-primary ring-offset-2 ring-offset-card' : 'border-border'
                  )}
                  style={{ backgroundColor: c.primary }}
                >
                  {primaryColor === c.id && <Check className="h-3.5 w-3.5 stroke-[3]" />}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
