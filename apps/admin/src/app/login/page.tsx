'use client';

import React, { useState } from 'react';
import { Lock, Mail } from 'lucide-react';
import { useAdminAuth } from '@/context/AdminAuthContext';
import { ZookdAdminLogo } from '@/components/ZookdAdminLogo';
import { Alert, Badge, Button, Card, CardContent, Field, Input } from '@/components/ui';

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
    <div className="flex min-h-screen items-center justify-center bg-canvas px-4 py-10">
      <div className="w-full max-w-md space-y-6">
        <div className="text-center">
          <div className="mx-auto flex items-center justify-center">
            <ZookdAdminLogo size={54} />
          </div>
          <h1 className="mt-3 text-2xl font-bold tracking-tight text-foreground">
            <span className="text-primary">zookd</span> messenger admin
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Role-based operations, live debug logs &amp; E2EE telemetry
          </p>
        </div>

        <Card variant="elevated">
          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-4">
              {error && (
                <Alert variant="destructive" onClose={() => setError('')}>
                  {error}
                </Alert>
              )}

              <Field label="Admin Email" htmlFor="admin-email" required>
                <Input
                  id="admin-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  leftIcon={<Mail className="h-4 w-4" />}
                  placeholder="admin@zookd.app"
                />
              </Field>

              <Field label="Password" htmlFor="admin-password" required>
                <Input
                  id="admin-password"
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  leftIcon={<Lock className="h-4 w-4" />}
                  placeholder="••••••••"
                />
              </Field>

              <Button type="submit" size="lg" fullWidth loading={submitting}>
                {submitting ? 'Signing in...' : 'Sign In to Admin Console'}
              </Button>
            </form>
          </CardContent>
        </Card>

        <Card variant="default" padding="sm" className="space-y-2.5">
          <div className="flex items-center justify-between text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
            <span>Quick-Fill Demo Roles</span>
            <Badge variant="outline" size="sm" className="font-mono">
              Admin123!
            </Badge>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {DEMO_ROLES.map((item) => (
              <Card
                key={item.email}
                variant="interactive"
                padding="sm"
                className="bg-surface-2 p-2.5 text-left"
                onClick={() => {
                  setEmail(item.email);
                  setPassword('Admin123!');
                }}
              >
                <div className="text-xs font-semibold text-primary">{item.label}</div>
                <div className="text-[11px] text-muted-foreground truncate">{item.email}</div>
                <div className="text-[10px] text-muted-foreground/80 mt-0.5 truncate">{item.desc}</div>
              </Card>
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
}
