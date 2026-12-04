'use client';

import React, { useEffect, useState } from 'react';
import { Plus, ShieldCheck, Trash2 } from 'lucide-react';
import { AdminShell } from '@/components/AdminShell';
import { useAdminAuth } from '@/context/AdminAuthContext';
import { AdminRole, adminFetch } from '@/lib/api';

const ROLES: AdminRole[] = ['SUPER_ADMIN', 'ADMIN', 'MODERATOR', 'SUPPORT', 'AUDITOR'];

export default function AdminsPage() {
  const { admin: currentAdmin, hasPermission } = useAdminAuth();
  const [admins, setAdmins] = useState<any[]>([]);
  const [rolePermissions, setRolePermissions] = useState<Record<string, string[]>>({});
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<AdminRole>('MODERATOR');
  const [msg, setMsg] = useState('');

  const load = async () => {
    const data = await adminFetch<{ admins: any[]; rolePermissions: Record<string, string[]> }>('/admins');
    setAdmins(data.admins);
    setRolePermissions(data.rolePermissions);
  };

  useEffect(() => {
    load();
  }, []);

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg('');
    try {
      await adminFetch('/admins', {
        method: 'POST',
        body: JSON.stringify({ email, name, password, role }),
      });
      setEmail('');
      setName('');
      setPassword('');
      setMsg('Admin user created.');
      load();
    } catch (err: any) {
      setMsg(err.message);
    }
  };

  const updateRole = async (id: string, nextRole: string) => {
    try {
      await adminFetch(`/admins/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ role: nextRole }),
      });
      load();
    } catch (err: any) {
      setMsg(err.message);
    }
  };

  const toggleActive = async (adm: any) => {
    try {
      await adminFetch(`/admins/${adm.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !adm.isActive }),
      });
      load();
    } catch (err: any) {
      setMsg(err.message);
    }
  };

  const remove = async (adm: any) => {
    if (!window.confirm(`Delete admin user ${adm.email}?`)) return;
    try {
      await adminFetch(`/admins/${adm.id}`, { method: 'DELETE' });
      load();
    } catch (err: any) {
      setMsg(err.message);
    }
  };

  return (
    <AdminShell title="Admin Team & RBAC Roles" subtitle="Multi-user & multi-role access control across Zookd operations">
      {msg && <div className="rounded-lg border border-zookd-accent/40 bg-zookd-accent/10 px-4 py-2 text-xs text-emerald-200">{msg}</div>}

      {hasPermission('admins:manage') && (
        <form onSubmit={create} className="rounded-xl border border-zookd-border bg-zookd-panel p-5 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <Plus className="h-4 w-4 text-zookd-accent" /> Add Admin Team Member
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Full Name"
              className="rounded-lg border border-zookd-border bg-zookd-card px-3 py-2 text-sm"
            />
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Email address"
              className="rounded-lg border border-zookd-border bg-zookd-card px-3 py-2 text-sm"
            />
            <input
              type="password"
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Password (min 8)"
              className="rounded-lg border border-zookd-border bg-zookd-card px-3 py-2 text-sm"
            />
            <select
              value={role}
              onChange={(e) => setRole(e.target.value as AdminRole)}
              className="rounded-lg border border-zookd-border bg-zookd-card px-3 py-2 text-sm"
            >
              {ROLES.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
            <button type="submit" className="rounded-lg bg-zookd-accent px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-zookd-accentHover">
              Create Admin
            </button>
          </div>
        </form>
      )}

      <div className="overflow-x-auto rounded-xl border border-zookd-border bg-zookd-panel">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-zookd-border bg-zookd-card text-xs uppercase text-zookd-muted">
            <tr>
              <th className="px-4 py-3">Admin</th>
              <th className="px-4 py-3">Role</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Last Login</th>
              <th className="px-4 py-3 text-right">Manage</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zookd-border text-xs">
            {admins.map((a) => (
              <tr key={a.id}>
                <td className="px-4 py-3">
                  <div className="font-semibold text-zookd-text">{a.name}</div>
                  <div className="text-zookd-muted">{a.email}</div>
                </td>
                <td className="px-4 py-3">
                  {hasPermission('admins:manage') && a.id !== currentAdmin?.id ? (
                    <select
                      value={a.role}
                      onChange={(e) => updateRole(a.id, e.target.value)}
                      className="rounded border border-zookd-border bg-zookd-card px-2 py-1 text-xs"
                    >
                      {ROLES.map((r) => (
                        <option key={r} value={r}>
                          {r}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <span className="font-semibold text-zookd-accent">{a.role}</span>
                  )}
                </td>
                <td className="px-4 py-3">
                  <button
                    disabled={!hasPermission('admins:manage') || a.id === currentAdmin?.id}
                    onClick={() => toggleActive(a)}
                    className={`rounded-full px-2.5 py-0.5 text-[11px] ${
                      a.isActive ? 'bg-emerald-500/20 text-emerald-300' : 'bg-rose-500/20 text-rose-300'
                    }`}
                  >
                    {a.isActive ? 'Active' : 'Disabled'}
                  </button>
                </td>
                <td className="px-4 py-3 text-zookd-muted">{a.lastLoginAt ? new Date(a.lastLoginAt).toLocaleString() : 'Never'}</td>
                <td className="px-4 py-3 text-right">
                  {hasPermission('admins:manage') && a.id !== currentAdmin?.id && (
                    <button
                      onClick={() => remove(a)}
                      className="rounded-lg border border-rose-500/40 p-1.5 text-rose-300 hover:bg-rose-500/10"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="rounded-xl border border-zookd-border bg-zookd-panel p-5 space-y-3">
        <div className="flex items-center gap-2 text-sm font-semibold">
          <ShieldCheck className="h-4 w-4 text-zookd-accent" /> Role Permission Matrix
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
          {Object.entries(rolePermissions).map(([r, perms]) => (
            <div key={r} className="rounded-lg bg-zookd-card p-3 space-y-2">
              <div className="text-xs font-bold text-zookd-accent">{r}</div>
              <div className="flex flex-wrap gap-1">
                {perms.map((p) => (
                  <span key={p} className="rounded bg-zookd-panel px-1.5 py-0.5 font-mono text-[10px] text-zookd-muted">
                    {p}
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </AdminShell>
  );
}
