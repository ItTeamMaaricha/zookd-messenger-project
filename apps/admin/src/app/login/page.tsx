'use client';

import React, { useState } from 'react';
import { Lock, Mail, AlertCircle } from 'lucide-react';
import { useAdminAuth } from '@/context/AdminAuthContext';
import { ZookdAdminLogo } from '@/components/ZookdAdminLogo';

const DEMO_ROLES = [
  { email: 'admin@zookd.app', role: 'SUPER_ADMIN', label: 'Super Admin', desc: 'Full control + RBAC + Deletion' },
  { email: 'mod@zookd.app', role: 'MODERATOR', label: 'Moderator', desc: 'Users, Groups, Calls, Logs' },
  { email: 'support@zookd.app', role: 'SUPPORT', label: 'Support', desc: 'Read users, E2EE, Calls, Logs' },
  { email: 'auditor@zookd.app', role: 'AUDITOR', label: 'Auditor', desc: 'Logs, Audit Trail & Metrics' },
];

export default function AdminLoginPage() {
  const { login } = useAdminAuth();
  const [email, setEmail] = useState('admin@zookd.app');
  const [password, setPassword] = useState('Admin123!');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await login(email, password);
    } catch (err: any) {
      setError(err.message || 'Sign in failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-zookd-bg px-4 py-10">
      <div className="w-full max-w-md space-y-6">
        <div className="text-center">
          <div className="mx-auto flex items-center justify-center">
            <ZookdAdminLogo size={54} />
          </div>
          <h1 className="mt-3 text-2xl font-bold tracking-tight text-zookd-text">
            <span className="text-zookd-accent">zookd</span> messenger admin
          </h1>
          <p className="mt-1 text-sm text-zookd-muted">Role-based operations, live debug logs & E2EE telemetry</p>
        </div>

        <form
          onSubmit={handleSubmit}
          className="rounded-2xl border border-zookd-border bg-zookd-panel p-6 shadow-xl space-y-4"
        >
          {error && (
            <div className="flex items-center gap-2 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2.5 text-sm text-rose-300">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-zookd-muted mb-1.5">Admin Email</label>
            <div className="relative">
              <Mail className="absolute left-3 top-2.5 h-4 w-4 text-zookd-muted" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-lg border border-zookd-border bg-zookd-card pl-9 pr-3 py-2 text-sm text-zookd-text focus:border-zookd-accent focus:outline-none"
                placeholder="admin@zookd.app"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-zookd-muted mb-1.5">Password</label>
            <div className="relative">
              <Lock className="absolute left-3 top-2.5 h-4 w-4 text-zookd-muted" />
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded-lg border border-zookd-border bg-zookd-card pl-9 pr-3 py-2 text-sm text-zookd-text focus:border-zookd-accent focus:outline-none"
                placeholder="••••••••"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-lg bg-zookd-accent py-2.5 text-sm font-semibold text-slate-950 hover:bg-zookd-accentHover disabled:opacity-50 transition-colors"
          >
            {submitting ? 'Signing in...' : 'Sign In to Admin Console'}
          </button>
        </form>

        <div className="rounded-2xl border border-zookd-border bg-zookd-panel p-4 space-y-2.5">
          <div className="text-xs font-medium text-zookd-muted uppercase tracking-wider">
            Quick-Fill Demo Roles (Password: <span className="text-zookd-text font-mono">Admin123!</span>)
          </div>
          <div className="grid grid-cols-2 gap-2">
            {DEMO_ROLES.map((item) => (
              <button
                key={item.email}
                type="button"
                onClick={() => {
                  setEmail(item.email);
                  setPassword('Admin123!');
                }}
                className="rounded-lg border border-zookd-border bg-zookd-card p-2.5 text-left hover:border-zookd-accent/60 transition-colors"
              >
                <div className="text-xs font-semibold text-zookd-accent">{item.label}</div>
                <div className="text-[11px] text-zookd-muted truncate">{item.email}</div>
                <div className="text-[10px] text-slate-400 mt-0.5 truncate">{item.desc}</div>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
