'use client';

import React, { useEffect, useState } from 'react';
import { Database, ExternalLink, Server, Sparkles } from 'lucide-react';
import { AdminShell } from '@/components/AdminShell';
import { useAdminAuth } from '@/context/AdminAuthContext';
import { API_URL, adminFetch } from '@/lib/api';

export default function SettingsPage() {
  const { hasPermission } = useAdminAuth();
  const [config, setConfig] = useState<any>(null);
  const [msg, setMsg] = useState('');

  useEffect(() => {
    adminFetch('/system').then(setConfig).catch(() => {});
  }, []);

  const seedDemo = async () => {
    const res = await adminFetch('/system/seed-demo', { method: 'POST' });
    setMsg(`Verified ${res.users?.length || 5} demo messenger accounts + multi-role admin accounts.`);
  };

  return (
    <AdminShell title="System & Platform Configuration" subtitle="Business rules, storage, SMS, WebRTC/LiveKit & observability endpoints">
      {msg && <div className="rounded-lg border border-zookd-accent/40 bg-zookd-accent/10 px-4 py-2 text-xs text-emerald-200">{msg}</div>}

      {config && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="rounded-xl border border-zookd-border bg-zookd-panel p-5 space-y-3">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <Database className="h-4 w-4 text-zookd-accent" /> Enforced Business & Security Rules
            </div>
            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <Kv label="Max Friends / User" value={`${config.limits.maxFriendsLimit} friends`} />
              <Kv label="Max Group Members" value={`${config.limits.maxGroupMembersLimit} members`} />
              <Kv label="Text Edit Window" value={`${config.limits.messageEditWindowMinutes} minutes`} />
              <Kv label="Delete For Everyone" value={`${config.limits.messageDeleteEveryoneWindowHours} hours`} />
              <Kv label="OTP Expiry" value={`${config.limits.otpExpirySeconds}s`} />
              <Kv label="Max OTP Attempts" value={`${config.limits.maxOtpAttempts}`} />
            </div>
          </div>

          <div className="rounded-xl border border-zookd-border bg-zookd-panel p-5 space-y-3">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <Server className="h-4 w-4 text-sky-400" /> Infrastructure & Integrations
            </div>
            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <Kv label="Environment" value={config.environment} />
              <Kv label="Storage Driver" value={`${config.services.storageDriver} (${config.services.s3Bucket})`} />
              <Kv label="SMS Provider" value={config.services.smsProvider} />
              <Kv label="Firebase Project" value={config.services.firebaseProjectId} />
              <Kv label="TURN Relay" value={config.services.turnConfigured ? 'Configured' : 'STUN Only'} />
              <Kv label="LiveKit SFU" value={config.services.livekitConfigured ? 'Configured' : 'Not Configured'} />
            </div>
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-zookd-border bg-zookd-panel p-5">
        {hasPermission('system:seed') && (
          <button
            onClick={seedDemo}
            className="flex items-center gap-2 rounded-lg bg-zookd-accent px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-zookd-accentHover"
          >
            <Sparkles className="h-4 w-4" /> Verify / Seed Demo & Admin Accounts
          </button>
        )}
        <a
          href={`${API_URL}/metrics`}
          target="_blank"
          rel="noreferrer"
          className="flex items-center gap-1.5 rounded-lg border border-zookd-border bg-zookd-card px-4 py-2 text-xs hover:bg-zookd-hover"
        >
          Prometheus Metrics <ExternalLink className="h-3.5 w-3.5" />
        </a>
        <a
          href={`${API_URL}/api-docs`}
          target="_blank"
          rel="noreferrer"
          className="flex items-center gap-1.5 rounded-lg border border-zookd-border bg-zookd-card px-4 py-2 text-xs hover:bg-zookd-hover"
        >
          Swagger OpenAPI Docs <ExternalLink className="h-3.5 w-3.5" />
        </a>
      </div>
    </AdminShell>
  );
}

function Kv({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg bg-zookd-card px-3 py-2">
      <div className="text-[10px] uppercase tracking-wider text-zookd-muted">{label}</div>
      <div className="mt-0.5 font-medium text-zookd-text truncate">{value}</div>
    </div>
  );
}
