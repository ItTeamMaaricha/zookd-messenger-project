'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { BellRing, CheckCircle2, RefreshCw, Send, Smartphone, XCircle } from 'lucide-react';
import { AdminShell } from '@/components/layout/AdminShell';
import { StatCard, StatisticsGrid } from '@/components/sections/StatCard';
import { StatusBadge } from '@/components/shared/StatusBadge';
import { Button, Card, DataTable, type DataTableColumn, Input } from '@/components/ui';
import { useAdminAuth } from '@/context/AdminAuthContext';
import { adminFetch } from '@/lib/api';

interface DeliveryRow {
  id: string;
  provider: string;
  status: string;
  attempts: number;
  lastAttemptAt: string | null;
  createdAt: string;
  user: {
    id: string;
    phoneNumber: string;
    profile?: { displayName: string | null } | null;
  };
  pushToken?: { platform: string; deviceName: string | null } | null;
  notification?: { type: string; title: string } | null;
}

interface DeliverySummary {
  deliveries: DeliveryRow[];
  activePushTokens: number;
  sentDeliveries: number;
  failedDeliveries: number;
}

export default function NotificationsPage() {
  const { hasPermission } = useAdminAuth();
  const [summary, setSummary] = useState<DeliverySummary>({
    deliveries: [],
    activePushTokens: 0,
    sentDeliveries: 0,
    failedDeliveries: 0,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [sending, setSending] = useState(false);
  const [broadcastFeedback, setBroadcastFeedback] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setSummary(await adminFetch<DeliverySummary>('/notifications/deliveries?limit=100'));
    } catch (err: any) {
      setError(err?.message || 'Unable to load notification delivery status');
    } finally {
      setLoading(false);
    }
  }, []);

  const handleBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !body.trim()) return;
    setSending(true);
    setError(null);
    setBroadcastFeedback(null);
    try {
      const res = await adminFetch<{ sentCount: number }>('/notifications/broadcast', {
        method: 'POST',
        body: JSON.stringify({ title: title.trim(), body: body.trim() }),
      });
      setBroadcastFeedback(`Announcement sent to ${res.sentCount} active user(s).`);
      setTitle('');
      setBody('');
      await load();
    } catch (err: any) {
      setError(err?.message || 'Unable to send broadcast announcement');
    } finally {
      setSending(false);
    }
  };

  useEffect(() => {
    void load();
  }, [load]);

  const columns: DataTableColumn<DeliveryRow>[] = [
    {
      key: 'recipient',
      header: 'Recipient',
      render: (row) => (
        <div className="min-w-0">
          <div className="truncate font-medium text-foreground">
            {row.user.profile?.displayName || 'Unnamed user'}
          </div>
          <div className="truncate text-xs text-muted-foreground">{row.user.phoneNumber}</div>
        </div>
      ),
    },
    {
      key: 'notification',
      header: 'Notification',
      render: (row) => (
        <div className="min-w-0">
          <div className="truncate text-foreground">{row.notification?.title || 'Push delivery'}</div>
          <div className="truncate text-xs text-muted-foreground">{row.notification?.type || 'Silent call update'}</div>
        </div>
      ),
    },
    {
      key: 'device',
      header: 'Device / Provider',
      render: (row) => (
        <div>
          <div className="text-foreground">{row.pushToken?.deviceName || row.pushToken?.platform || 'Unknown device'}</div>
          <div className="text-xs text-muted-foreground">
            {row.provider} · {row.pushToken?.platform || 'token unavailable'}
          </div>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Delivery',
      render: (row) => <StatusBadge status={row.status} />,
    },
    {
      key: 'attempts',
      header: 'Attempts',
      render: (row) => <span className="text-foreground">{row.attempts}</span>,
    },
    {
      key: 'created',
      header: 'Last update',
      render: (row) => (
        <span className="text-muted-foreground">
          {new Date(row.lastAttemptAt || row.createdAt).toLocaleString()}
        </span>
      ),
    },
  ];

  return (
    <AdminShell
      title="Push Notifications"
      subtitle="Registered device coverage and recent push delivery outcomes"
      actions={
        <Button variant="secondary" size="sm" onClick={() => void load()} loading={loading}>
          {!loading && <RefreshCw className="h-3.5 w-3.5" />}
          Refresh
        </Button>
      }
    >
      {error && (
        <div role="alert" className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-300">
          {error}
        </div>
      )}

      <StatisticsGrid>
        <StatCard title="Active push devices" value={summary.activePushTokens} icon={Smartphone} accentClass="text-sky-400" />
        <StatCard title="Sent deliveries" value={summary.sentDeliveries} icon={CheckCircle2} accentClass="text-emerald-400" />
        <StatCard title="Failed deliveries" value={summary.failedDeliveries} icon={XCircle} accentClass="text-rose-400" />
        <StatCard title="Recent delivery logs" value={summary.deliveries.length} icon={BellRing} accentClass="text-amber-400" />
      </StatisticsGrid>

      {hasPermission('system:read') && (
        <Card className="p-4">
          <form onSubmit={(e) => void handleBroadcast(e)} className="space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-sm font-semibold text-foreground">System Announcement Broadcast</h2>
                <p className="text-xs text-muted-foreground">
                  Send a real-time notification and push alert to all active messenger users.
                </p>
              </div>
              {broadcastFeedback && (
                <span className="text-xs font-medium text-emerald-400">{broadcastFeedback}</span>
              )}
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <Input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Announcement title"
                maxLength={120}
              />
              <Input
                value={body}
                onChange={(e) => setBody(e.target.value)}
                placeholder="Announcement message"
                className="sm:col-span-2"
                maxLength={400}
              />
            </div>
            <div className="flex justify-end">
              <Button type="submit" size="sm" loading={sending} disabled={!title.trim() || !body.trim()}>
                <Send className="h-3.5 w-3.5" />
                Send Announcement
              </Button>
            </div>
          </form>
        </Card>
      )}

      <DataTable
        columns={columns}
        data={summary.deliveries}
        rowKey={(row) => row.id}
        loading={loading}
        emptyTitle="No push deliveries yet"
        emptyDescription="Push attempts will appear here after users register a device and receive notifications."
      />
    </AdminShell>
  );
}
