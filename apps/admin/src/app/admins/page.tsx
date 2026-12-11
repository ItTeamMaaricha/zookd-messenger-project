'use client';

import React, { useEffect, useState } from 'react';
import { Plus, ShieldCheck, Trash2 } from 'lucide-react';
import { AdminShell } from '@/components/layout/AdminShell';
import { StatusBadge } from '@/components/shared/StatusBadge';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  ConfirmDialog,
  DataTable,
  type DataTableColumn,
  Field,
  Input,
  Select,
} from '@/components/ui';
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
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [msg, setMsg] = useState<{ text: string; tone: 'success' | 'destructive' } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<any>(null);

  const load = async () => {
    setLoading(true);
    try {
      const data = await adminFetch<{ admins: any[]; rolePermissions: Record<string, string[]> }>('/admins');
      setAdmins(data.admins);
      setRolePermissions(data.rolePermissions);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    setCreating(true);
    try {
      await adminFetch('/admins', {
        method: 'POST',
        body: JSON.stringify({ email, name, password, role }),
      });
      setEmail('');
      setName('');
      setPassword('');
      setMsg({ text: 'Admin user created.', tone: 'success' });
      load();
    } catch (err: any) {
      setMsg({ text: err.message, tone: 'destructive' });
    } finally {
      setCreating(false);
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
      setMsg({ text: err.message, tone: 'destructive' });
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
      setMsg({ text: err.message, tone: 'destructive' });
    }
  };

  const confirmRemove = async () => {
    if (!deleteTarget) return;
    try {
      await adminFetch(`/admins/${deleteTarget.id}`, { method: 'DELETE' });
      setDeleteTarget(null);
      load();
    } catch (err: any) {
      setMsg({ text: err.message, tone: 'destructive' });
    }
  };

  const columns: DataTableColumn<any>[] = [
    {
      key: 'admin',
      header: 'Admin',
      render: (a) => (
        <div>
          <div className="font-semibold text-foreground">{a.name}</div>
          <div className="text-muted-foreground">{a.email}</div>
        </div>
      ),
    },
    {
      key: 'role',
      header: 'Role',
      render: (a) =>
        hasPermission('admins:manage') && a.id !== currentAdmin?.id ? (
          <Select
            selectSize="sm"
            value={a.role}
            onChange={(e) => updateRole(a.id, e.target.value)}
            aria-label={`Change role for ${a.name}`}
          >
            {ROLES.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </Select>
        ) : (
          <StatusBadge status={a.role} />
        ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (a) => (
        <Button
          variant="ghost"
          size="xs"
          className="p-0 h-auto hover:bg-transparent"
          disabled={!hasPermission('admins:manage') || a.id === currentAdmin?.id}
          onClick={() => toggleActive(a)}
        >
          <StatusBadge status={a.isActive ? 'ACTIVE' : 'DISABLED'} label={a.isActive ? 'Active' : 'Disabled'} />
        </Button>
      ),
    },
    {
      key: 'lastLogin',
      header: 'Last Login',
      render: (a) => (
        <span className="text-muted-foreground">{a.lastLoginAt ? new Date(a.lastLoginAt).toLocaleString() : 'Never'}</span>
      ),
    },
    {
      key: 'manage',
      header: 'Manage',
      align: 'right',
      render: (a) =>
        hasPermission('admins:manage') && a.id !== currentAdmin?.id ? (
          <Button variant="destructive" size="icon" onClick={() => setDeleteTarget(a)} title="Delete Admin">
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        ) : null,
    },
  ];

  return (
    <AdminShell
      title="Admin Team & RBAC Roles"
      subtitle="Multi-user & multi-role access control across Zookd operations"
    >
      {msg && (
        <Alert variant={msg.tone} onClose={() => setMsg(null)}>
          {msg.text}
        </Alert>
      )}

      {hasPermission('admins:manage') && (
        <Card>
          <CardHeader>
            <CardTitle>
              <Plus className="h-4 w-4 text-primary" /> Add Admin Team Member
            </CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={create} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
              <Field label="Full Name" required>
                <Input required value={name} onChange={(e) => setName(e.target.value)} placeholder="Full Name" />
              </Field>
              <Field label="Email Address" required>
                <Input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Email address"
                />
              </Field>
              <Field label="Password (min 8)" required>
                <Input
                  type="password"
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Password (min 8)"
                />
              </Field>
              <Field label="Role">
                <Select
                  value={role}
                  onChange={(e) => setRole(e.target.value as AdminRole)}
                  containerClassName="w-full"
                >
                  {ROLES.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </Select>
              </Field>
              <Button type="submit" fullWidth loading={creating}>
                Create Admin
              </Button>
            </form>
          </CardContent>
        </Card>
      )}

      <DataTable
        columns={columns}
        data={admins}
        rowKey={(a) => a.id}
        loading={loading}
        emptyTitle="No admin accounts found"
      />

      <Card>
        <CardHeader>
          <CardTitle>
            <ShieldCheck className="h-4 w-4 text-primary" /> Role Permission Matrix
          </CardTitle>
        </CardHeader>
        <CardContent className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
          {Object.entries(rolePermissions).map(([r, perms]) => (
            <Card key={r} variant="compact" padding="sm" className="space-y-2">
              <StatusBadge status={r} />
              <div className="flex flex-wrap gap-1">
                {perms.map((p) => (
                  <Badge key={p} variant="outline" size="sm" className="rounded font-mono">
                    {p}
                  </Badge>
                ))}
              </div>
            </Card>
          ))}
        </CardContent>
      </Card>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={confirmRemove}
        title="Delete Admin Account"
        description={`Delete admin account ${deleteTarget?.email}? They will immediately lose access to the Admin Console.`}
        confirmLabel="Delete Admin"
      />
    </AdminShell>
  );
}
