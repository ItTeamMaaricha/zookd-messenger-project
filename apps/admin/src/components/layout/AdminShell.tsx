'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { LogOut, Menu, Monitor, Moon, Sun, X } from 'lucide-react';
import { useAdminAuth } from '@/context/AdminAuthContext';
import { useAdminTheme } from '@/context/ThemeContext';
import { ZookdAdminLogo } from '@/components/ZookdAdminLogo';
import { ADMIN_NAV_GROUPS, ADMIN_NAV_ITEMS } from '@/config/navigation';
import { Breadcrumb, Button, Spinner } from '@/components/ui';
import { StatusBadge } from '@/components/shared/StatusBadge';
import { cn } from '@/lib/cva';

export interface PageHeaderProps {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
  onOpenMobileNav?: () => void;
}

export function PageHeader({ title, subtitle, actions, onOpenMobileNav }: PageHeaderProps) {
  const pathname = usePathname();
  const activeItem = ADMIN_NAV_ITEMS.find((n) => n.href === pathname);

  const breadcrumbs =
    pathname === '/'
      ? [{ label: 'Admin Console' }, { label: 'Overview' }]
      : [{ label: 'Admin Console', href: '/' }, { label: activeItem?.label || title }];

  return (
    <header className="sticky top-0 z-30 border-b border-border bg-surface/95 backdrop-blur px-4 sm:px-6 py-3.5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          {onOpenMobileNav && (
            <Button
              variant="ghost"
              size="icon"
              onClick={onOpenMobileNav}
              aria-label="Open navigation menu"
              className="lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </Button>
          )}
          <div className="min-w-0 space-y-0.5">
            <Breadcrumb items={breadcrumbs} />
            <h1 className="truncate text-lg font-semibold tracking-tight text-foreground">{title}</h1>
            {subtitle && <p className="truncate text-xs text-muted-foreground">{subtitle}</p>}
          </div>
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2 shrink-0">{actions}</div>}
      </div>
    </header>
  );
}

export function AdminShell({
  title,
  subtitle,
  actions,
  children,
}: {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  const { admin, loading, hasPermission, logout } = useAdminAuth();
  const { themeMode, setThemeMode } = useAdminTheme();
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);

  if (loading || !admin) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas">
        <div className="flex items-center gap-3 text-sm text-muted-foreground">
          <Spinner size="md" />
          <span>Loading Zookd Admin Console...</span>
        </div>
      </div>
    );
  }

  const visibleNav = ADMIN_NAV_ITEMS.filter((item) => hasPermission(item.permission));

  const sidebarContent = (
    <div className="flex h-full flex-col border-r border-border bg-surface">
      <div className="flex items-center justify-between border-b border-border px-5 py-4">
        <Link href="/" className="flex items-center gap-3 min-w-0" onClick={() => setMobileOpen(false)}>
          <ZookdAdminLogo size={34} />
          <div className="min-w-0">
            <div className="text-sm font-semibold tracking-tight text-foreground truncate">
              <span className="text-primary">zookd</span> admin
            </div>
            <div className="text-[11px] text-muted-foreground">Operations &amp; RBAC</div>
          </div>
        </Link>
        <Button
          variant="ghost"
          size="icon"
          onClick={() => setMobileOpen(false)}
          aria-label="Close navigation menu"
          className="lg:hidden"
        >
          <X className="h-4 w-4" />
        </Button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
        {ADMIN_NAV_GROUPS.map((group) => {
          const groupItems = visibleNav.filter((item) => item.group === group.id);
          if (groupItems.length === 0) return null;
          return (
            <div key={group.id} className="space-y-1">
              <div className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground/80">
                {group.label}
              </div>
              {groupItems.map((item) => {
                const active = pathname === item.href;
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMobileOpen(false)}
                    className={cn(
                      'flex items-center gap-3 rounded-lg px-3 py-2 text-xs font-medium transition-colors',
                      active
                        ? 'bg-primary/15 text-primary border border-primary/30'
                        : 'text-muted-foreground hover:bg-surface-2 hover:text-foreground border border-transparent'
                    )}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </Link>
                );
              })}
            </div>
          );
        })}
      </nav>

      <div className="border-t border-border p-4 space-y-3">
        <div className="flex items-center justify-between gap-1 rounded-xl border border-border/70 bg-card p-1">
          {(
            [
              { id: 'SYSTEM', label: 'System', Icon: Monitor },
              { id: 'DARK', label: 'Dark', Icon: Moon },
              { id: 'LIGHT', label: 'Light', Icon: Sun },
            ] as const
          ).map(({ id, label, Icon }) => (
            <Button
              key={id}
              variant={themeMode === id ? 'soft' : 'ghost'}
              size="xs"
              className="flex-1"
              onClick={() => setThemeMode(id)}
              title={`Theme: ${label}`}
              aria-label={`Switch theme to ${label}`}
            >
              <Icon className="h-4 w-4" />
            </Button>
          ))}
        </div>
        <div className="rounded-xl border border-border/70 bg-card p-3 space-y-1.5">
          <div className="truncate text-sm font-medium text-foreground">{admin.name}</div>
          <div className="truncate text-xs text-muted-foreground">{admin.email}</div>
          <div className="pt-1">
            <StatusBadge status={admin.role} size="sm" />
          </div>
        </div>
        <Button variant="destructive" size="sm" fullWidth onClick={logout}>
          <LogOut className="h-3.5 w-3.5" />
          Sign Out
        </Button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-canvas text-foreground">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen">{sidebarContent}</aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="fixed inset-0 bg-black/65" onClick={() => setMobileOpen(false)} />
          <div className="relative z-10 w-64 max-w-[82vw] h-full">{sidebarContent}</div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        <PageHeader
          title={title}
          subtitle={subtitle}
          actions={actions}
          onOpenMobileNav={() => setMobileOpen(true)}
        />
        <main className="flex-1 p-4 sm:p-6 space-y-6 max-w-[1600px] w-full mx-auto">{children}</main>
      </div>
    </div>
  );
}
