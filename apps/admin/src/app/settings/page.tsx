'use client';

import React, { useEffect, useState } from 'react';
import { Database, ExternalLink, Server, Sparkles } from 'lucide-react';
import { AdminShell } from '@/components/layout/AdminShell';
import { Alert, Button, Card, CardContent, CardHeader, CardTitle, InfoTile } from '@/components/ui';
import { useAdminAuth } from '@/context/AdminAuthContext';
import { API_URL, adminFetch } from '@/lib/api';

export default function SettingsPage() {
  const { hasPermission } = useAdminAuth();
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
