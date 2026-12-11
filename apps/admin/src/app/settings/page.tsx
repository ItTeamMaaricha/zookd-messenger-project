'use client';

import React, { useEffect, useState } from 'react';
import { Check, Database, ExternalLink, Monitor, Moon, Palette, Server, Sparkles, Sun } from 'lucide-react';
import { AdminShell } from '@/components/layout/AdminShell';
import { Alert, Button, Card, CardContent, CardDescription, CardHeader, CardTitle, InfoTile } from '@/components/ui';
import { useAdminAuth } from '@/context/AdminAuthContext';
import { useAdminTheme } from '@/context/ThemeContext';
import { API_URL, adminFetch } from '@/lib/api';

export default function SettingsPage() {
  const { hasPermission } = useAdminAuth();
  const { themeMode, primaryColor, colorOptions, setThemeMode, setPrimaryColor } = useAdminTheme();
  const [config, setConfig] = useState<any>(null);
  const [seeding, setSeeding] = useState(false);
  const [msg, setMsg] = useState('');

  useEffect(() => {
    adminFetch('/system').then(setConfig).catch(() => {});
  }, []);

  const seedDemo = async () => {
    setSeeding(true);
    try {
      const res = await adminFetch('/system/seed-demo', { method: 'POST' });
      setMsg(`Verified ${res.users?.length || 5} demo messenger accounts + multi-role admin accounts.`);
    } finally {
      setSeeding(false);
    }
  };

  return (
    <AdminShell
      title="System & Platform Configuration"
      subtitle="Business rules, storage, SMS, WebRTC/LiveKit & observability endpoints"
    >
      {msg && (
        <Alert variant="success" onClose={() => setMsg('')}>
          {msg}
        </Alert>
      )}

      {config && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <Card>
            <CardHeader>
              <CardTitle>
                <Database className="h-4 w-4 text-primary" /> Enforced Business &amp; Security Rules
              </CardTitle>
            </CardHeader>
            <CardContent className="grid grid-cols-2 gap-2.5">
              <InfoTile
                label="Default Max Friends / User"
                value={`${config.limits.maxFriendsLimit} friends (editable per user)`}
              />
              <InfoTile label="Max Group Members" value={`${config.limits.maxGroupMembersLimit} members`} />
              <InfoTile label="Text Edit Window" value={`${config.limits.messageEditWindowMinutes} minutes`} />
              <InfoTile
                label="Delete For Everyone"
                value={`${config.limits.messageDeleteEveryoneWindowHours} hours`}
              />
              <InfoTile label="OTP Expiry" value={`${config.limits.otpExpirySeconds}s`} />
              <InfoTile label="Max OTP Attempts" value={`${config.limits.maxOtpAttempts}`} />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>
                <Server className="h-4 w-4 text-sky-400" /> Infrastructure &amp; Integrations
              </CardTitle>
            </CardHeader>
            <CardContent className="grid grid-cols-2 gap-2.5">
              <InfoTile label="Environment" value={config.environment} />
              <InfoTile
                label="Storage Driver"
                value={`${config.services.storageDriver} (${config.services.s3Bucket})`}
              />
              <InfoTile label="SMS Provider" value={config.services.smsProvider} />
              <InfoTile label="Firebase Project" value={config.services.firebaseProjectId} />
              <InfoTile
                label="TURN Relay"
                value={config.services.turnConfigured ? 'Configured' : 'STUN Only'}
                tone={config.services.turnConfigured ? 'success' : 'warning'}
              />
              <InfoTile
                label="LiveKit SFU"
                value={config.services.livekitConfigured ? 'Configured' : 'Not Configured'}
                tone={config.services.livekitConfigured ? 'success' : 'warning'}
              />
            </CardContent>
          </Card>
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle>
            <Palette className="h-4 w-4 text-primary" /> Console Appearance
          </CardTitle>
          <CardDescription>
            Customize theme mode and primary accent color across the admin console
          </CardDescription>
        </CardHeader>
        <CardContent className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="space-y-2.5">
            <div className="text-xs font-medium uppercase tracking-wider text-muted-foreground">Theme Mode</div>
            <div className="grid grid-cols-3 gap-2.5">
              {(
                [
                  { id: 'SYSTEM', label: 'System', Icon: Monitor },
                  { id: 'DARK', label: 'Dark', Icon: Moon },
                  { id: 'LIGHT', label: 'Light', Icon: Sun },
                ] as const
              ).map(({ id, label, Icon }) => {
                const active = themeMode === id;
                return (
                  <Button
                    key={id}
                    variant={active ? 'soft' : 'outline'}
                    className="h-12 justify-center gap-2"
                    onClick={() => setThemeMode(id)}
                    aria-label={`${label} theme mode`}
                    title={label}
                  >
                    <Icon className="h-4 w-4" />
                    {active && <Check className="h-3.5 w-3.5" />}
                  </Button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2.5">
            <div className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
              Primary Accent Color
            </div>
            <div className="grid grid-cols-6 gap-2.5">
              {colorOptions.map((option) => {
                const active = primaryColor === option.id;
                return (
                  <Button
                    key={option.id}
                    variant={active ? 'soft' : 'outline'}
                    size="sm"
                    className="h-11 p-0 justify-center"
                    onClick={() => setPrimaryColor(option.id)}
                    aria-label={option.label}
                    title={option.label}
                  >
                    <span
                      className="h-6 w-6 rounded-full shrink-0 border border-white/20 flex items-center justify-center text-white"
                      style={{ backgroundColor: option.primary }}
                    >
                      {active && <Check className="h-3.5 w-3.5 stroke-[3]" />}
                    </span>
                  </Button>
                );
              })}
            </div>
          </div>
        </CardContent>
      </Card>

      <Card padding="md">
        <div className="flex flex-wrap items-center gap-3">
          {hasPermission('system:seed') && (
            <Button onClick={seedDemo} loading={seeding}>
              <Sparkles className="h-4 w-4" /> Verify / Seed Demo &amp; Admin Accounts
            </Button>
          )}
          <Button href={`${API_URL}/metrics`} external variant="secondary">
            Prometheus Metrics <ExternalLink className="h-3.5 w-3.5" />
          </Button>
          <Button href={`${API_URL}/api-docs`} external variant="secondary">
            Swagger OpenAPI Docs <ExternalLink className="h-3.5 w-3.5" />
          </Button>
        </div>
      </Card>
    </AdminShell>
  );
}
