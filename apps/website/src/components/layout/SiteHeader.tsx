'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Download, Menu, X } from 'lucide-react';
import { mainNavigation } from '@/config/navigation';
import { siteConfig } from '@/config/site';
import { cn } from '@/lib/utils/cn';
import { Button } from '@/components/ui';
import { BrandMark } from './BrandMark';
import { PageContainer } from './PageContainer';
import { ThemeControls } from './ThemeControls';

export function SiteHeader() {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <header className="sticky top-0 z-40 border-b border-border bg-background/95 backdrop-blur">
      <PageContainer className="flex h-16 items-center justify-between gap-4">
        <Link href="/" className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-md">
          <BrandMark size={32} />
        </Link>

        <nav aria-label="Main navigation" className="hidden md:flex items-center gap-1">
          {mainNavigation.map((item) => {
            const active = pathname === item.href || (item.href !== '/' && pathname.startsWith(item.href));
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  'rounded-md px-3 py-2 text-sm font-medium transition-colors',
                  active
                    ? 'bg-primary/15 text-primary'
                    : 'text-muted-foreground hover:bg-muted/60 hover:text-foreground'
                )}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="hidden md:flex items-center gap-2.5">
          <ThemeControls />
          <Button variant="outline" size="sm" href={siteConfig.webAppUrl} external>
            Launch Web App
          </Button>
          <Button variant="primary" size="sm" href="/download">
            <Download className="h-3.5 w-3.5" />
            Get Android APK
          </Button>
        </div>

        <button
          type="button"
          onClick={() => setMobileOpen((o) => !o)}
          aria-expanded={mobileOpen}
          aria-label="Toggle navigation menu"
          className="md:hidden rounded-md p-2 text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </PageContainer>

      {mobileOpen && (
        <div className="md:hidden border-t border-border bg-card px-4 py-4 space-y-2">
          <nav aria-label="Mobile navigation" className="flex flex-col gap-1">
            {mainNavigation.map((item) => {
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileOpen(false)}
                  className={cn(
                    'rounded-md px-3 py-2.5 text-sm font-medium',
                    active ? 'bg-primary/15 text-primary' : 'text-foreground hover:bg-muted'
                  )}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>
          <div className="pt-2 flex flex-col gap-2">
            <Button variant="outline" size="md" fullWidth href={siteConfig.webAppUrl} external>
              Launch Web App
            </Button>
            <Button variant="primary" size="md" fullWidth href="/download" onClick={() => setMobileOpen(false)}>
              <Download className="h-4 w-4" />
              Get Android APK
            </Button>
          </div>
          <ThemeControls compact />
        </div>
      )}
    </header>
  );
}
