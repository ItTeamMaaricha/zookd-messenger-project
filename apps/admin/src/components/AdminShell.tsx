'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Activity,
  Ban,
  CreditCard,
  FileCode2,
  FolderArchive,
  KeyRound,
  LogOut,
  Menu,
  MessageSquare,
  PhoneCall,
  ScrollText,
  Settings,
  Shield,
  ShieldCheck,
  Smartphone,
  Users,
  X,
} from 'lucide-react';
import { useAdminAuth } from '@/context/AdminAuthContext';

interface NavItem {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  permission: string;
}

const NAV_ITEMS: NavItem[] = [
  { href: '/', label: 'Overview', icon: Activity, permission: 'overview:read' },
  { href: '/users', label: 'Messenger Users', icon: Users, permission: 'users:read' },
  { href: '/otps', label: 'OTP Monitor', icon: KeyRound, permission: 'otps:read' },
  { href: '/subscriptions', label: 'Subscriptions', icon: CreditCard, permission: 'subscriptions:read' },
  { href: '/conversations', label: 'Chats & Groups', icon: MessageSquare, permission: 'conversations:read' },
  { href: '/calls', label: 'Voice Calls', icon: PhoneCall, permission: 'calls:read' },
  { href: '/media', label: 'Media Storage', icon: FolderArchive, permission: 'media:read' },
  { href: '/devices', label: 'E2EE Devices', icon: Smartphone, permission: 'devices:read' },
  { href: '/logs', label: 'Live Debug Logs', icon: ScrollText, permission: 'logs:read' },
  { href: '/audit', label: 'Audit & Deletion', icon: FileCode2, permission: 'audit:read' },
  { href: '/admins', label: 'Admin Team & Roles', icon: ShieldCheck, permission: 'admins:read' },
  { href: '/settings', label: 'System Config', icon: Settings, permission: 'system:read' },
];

const ROLE_COLORS: Record<string, string> = {
  SUPER_ADMIN: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
  ADMIN: 'bg-sky-500/20 text-sky-300 border-sky-500/40',
  MODERATOR: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
  SUPPORT: 'bg-violet-500/20 text-violet-300 border-violet-500/40',
  AUDITOR: 'bg-rose-500/20 text-rose-300 border-rose-500/40',
};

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
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);

  if (loading || !admin) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-zookd-bg">
        <div className="flex items-center gap-3 text-zookd-muted">
          <div className="h-5 w-5 animate-spin rounded-full border-2 border-zookd-accent border-t-transparent" />
          <span>Loading Zookd Admin Console...</span>
        </div>
      </div>
    );
  }

  const visibleNav = NAV_ITEMS.filter((item) => hasPermission(item.permission));

  const sidebarContent = (
    <div className="flex h-full flex-col bg-zookd-panel border-r border-zookd-border">
      <div className="flex items-center justify-between px-5 py-4 border-b border-zookd-border">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-zookd-accent text-slate-950 font-bold">
            <Shield className="h-5 w-5" />
          </div>
          <div>
            <div className="text-sm font-semibold tracking-tight text-zookd-text">zookd admin</div>
            <div className="text-[11px] text-zookd-muted">Operations & RBAC</div>
          </div>
        </div>
        <button onClick={() => setMobileOpen(false)} className="lg:hidden text-zookd-muted hover:text-zookd-text">
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
        {visibleNav.map((item) => {
          const active = pathname === item.href;
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setMobileOpen(false)}
              className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
                active
                  ? 'bg-zookd-accent/15 text-zookd-accent border border-zookd-accent/30'
                  : 'text-zookd-muted hover:bg-zookd-card hover:text-zookd-text'
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span>{item.label}</span>
            </Link>
          );
        })}
      </nav>

      <div className="border-t border-zookd-border p-4 space-y-3">
        <div className="rounded-lg bg-zookd-card p-3">
          <div className="flex items-center justify-between gap-2">
            <span className="truncate text-sm font-medium text-zookd-text">{admin.name}</span>
          </div>
          <div className="truncate text-xs text-zookd-muted mt-0.5">{admin.email}</div>
          <span
            className={`mt-2 inline-block rounded-md border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${
              ROLE_COLORS[admin.role] || 'bg-slate-700 text-slate-200'
            }`}
          >
            {admin.role}
          </span>
        </div>
        <button
          onClick={logout}
          className="flex w-full items-center justify-center gap-2 rounded-lg border border-zookd-border bg-zookd-card px-3 py-2 text-xs font-medium text-rose-300 hover:bg-rose-500/10 hover:border-rose-500/30 transition-colors"
        >
          <LogOut className="h-4 w-4" />
          Sign Out
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-zookd-bg text-zookd-text">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen">{sidebarContent}</aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="fixed inset-0 bg-black/60" onClick={() => setMobileOpen(false)} />
          <div className="relative z-10 w-64 max-w-[80vw] h-full">{sidebarContent}</div>
        </div>
      )}

      {/* Main Area */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 flex items-center justify-between gap-4 border-b border-zookd-border bg-zookd-panel/95 backdrop-blur px-4 sm:px-6 py-3.5">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setMobileOpen(true)}
              className="lg:hidden rounded-lg p-1.5 text-zookd-muted hover:bg-zookd-card hover:text-zookd-text"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="min-w-0">
              <h1 className="truncate text-lg font-semibold text-zookd-text">{title}</h1>
              {subtitle && <p className="truncate text-xs text-zookd-muted">{subtitle}</p>}
            </div>
          </div>
          {actions && <div className="flex items-center gap-2 shrink-0">{actions}</div>}
        </header>

        <main className="flex-1 p-4 sm:p-6 space-y-6 max-w-[1600px] w-full mx-auto">{children}</main>
      </div>
    </div>
  );
}
