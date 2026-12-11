'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { io } from 'socket.io-client';
import {
  Activity,
  AlertTriangle,
  Database,
  FolderArchive,
  KeyRound,
  MessageSquare,
  PhoneCall,
  RefreshCw,
  Server,
  ShieldAlert,
  Users,
} from 'lucide-react';
import { AdminShell } from '@/components/layout/AdminShell';
import { StatCard, StatisticsGrid } from '@/components/sections/StatCard';
import { StatusBadge } from '@/components/shared/StatusBadge';
import { Alert, Button, Card, CardContent, CardHeader, CardTitle, EmptyState, InfoTile } from '@/components/ui';
import { SOCKET_URL, adminFetch, formatBytes, formatDuration, getAdminToken } from '@/lib/api';

export default function OverviewPage() {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await adminFetch('/overview');
      setData(res);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  useEffect(() => {
    const token = getAdminToken();
    if (!token) return;
    const socket = io(SOCKET_URL, { auth: { token }, transports: ['websocket', 'polling'] });
    socket.on('admin:otp', (otpEntry: any) => {
      setData((prev: any) => {
        if (!prev) return prev;
        const existing = prev.recentOtps || [];
        const updatedList = existing.some((o: any) => o.id === otpEntry.id)
          ? existing.map((o: any) => (o.id === otpEntry.id ? otpEntry : o))
          : [otpEntry, ...existing].slice(0, 8);
        return {
          ...prev,
          recentOtps: updatedList,
        };
      });
    });
    return () => {
      socket.disconnect();
    };
  }, []);

  const kpis = data?.kpis;
  const sys = data?.system;

  return (
    <AdminShell
      title="Dashboard Overview"
      subtitle="Real-time Zookd Messenger health, E2EE keys, media storage & recent telemetry"
      actions={
        <Button variant="secondary" size="sm" onClick={load} loading={loading}>
          {!loading && <RefreshCw className="h-3.5 w-3.5" />}
          Refresh
        </Button>
      }
    >
      {error && (
        <Alert variant="destructive" onClose={() => setError('')}>
          {error}
        </Alert>
      )}

      {kpis && (
        <StatisticsGrid columns={4}>
          <StatCard
            title="Messenger Users"
            value={kpis.totalUsers}
            sub={`${kpis.onlineUsers} online • ${kpis.suspendedUsers} suspended`}
            icon={Users}
            accentClass="text-emerald-400"
          />
          <StatCard
            title="Conversations & Messages"
            value={kpis.totalMessages}
            sub={`${kpis.totalConversations} chats (${kpis.groupConversations} groups) • ${kpis.encryptedMessages} E2EE`}
            icon={MessageSquare}
            accentClass="text-sky-400"
          />
          <StatCard
            title="Voice Calls (P2P + SFU)"
            value={kpis.totalCalls}
            sub={`${kpis.activeCalls} active • ${kpis.sfuCalls} SFU group sessions`}
            icon={PhoneCall}
            accentClass="text-violet-400"
          />
          <StatCard
            title="Active OTPs & Devices"
            value={`${kpis.activeOtpsCount ?? 0} OTPs`}
            sub={`${kpis.activeDevices}/${kpis.totalDevices} E2EE devices • ${formatBytes(kpis.totalMediaBytes)}`}
            icon={KeyRound}
            accentClass="text-amber-400"
          />
        </StatisticsGrid>
      )}

      {sys && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <Card>
            <CardHeader>
              <CardTitle>
                <Server className="h-4 w-4 text-primary" />
                Runtime &amp; Infrastructure
              </CardTitle>
            </CardHeader>
            <CardContent className="grid grid-cols-2 gap-2.5">
              <InfoTile label="Node.js" value={sys.nodeVersion} mono />
              <InfoTile label="Uptime" value={formatDuration(sys.uptimeSeconds)} />
              <InfoTile label="Memory (RSS / Heap)" value={`${sys.rssMb} / ${sys.heapUsedMb} MB`} />
              <InfoTile
                label="Socket.IO"
                value={sys.socketOnline ? 'Online' : 'Offline'}
                tone={sys.socketOnline ? 'success' : 'warning'}
              />
              <InfoTile label="Storage Driver" value={sys.storageDriver.toUpperCase()} />
              <InfoTile label="SMS Provider" value={sys.smsProvider.toUpperCase()} />
              <InfoTile label="Redis" value={sys.redisEnabled ? 'Enabled' : 'In-Memory'} />
              <InfoTile
                label="LiveKit SFU"
                value={sys.livekitConfigured ? 'Configured' : 'Not Set'}
                tone={sys.livekitConfigured ? 'success' : 'warning'}
              />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>
                <Activity className="h-4 w-4 text-sky-400" />
                Recent Admin Actions
              </CardTitle>
              <Link href="/audit" className="text-xs font-medium text-primary hover:underline">
                View all
              </Link>
            </CardHeader>
            <CardContent>
              <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                {data?.recentAudits?.length ? (
                  data.recentAudits.map((a: any) => (
                    <Card key={a.id} variant="compact" padding="sm" className="py-2 px-3 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium text-foreground">{a.action}</span>
                        <span className="text-[10px] text-muted-foreground">
                          {new Date(a.createdAt).toLocaleTimeString()}
                        </span>
                      </div>
                      <div className="text-muted-foreground truncate mt-0.5">
                        {a.adminEmail} ({a.adminRole}) • {a.targetType}
                      </div>
                    </Card>
                  ))
                ) : (
                  <EmptyState title="No admin actions recorded yet." className="py-6" />
                )}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>
                <AlertTriangle className="h-4 w-4 text-rose-400" />
                Recent Server Errors
              </CardTitle>
              <Link href="/logs" className="text-xs font-medium text-primary hover:underline">
                Live Console
              </Link>
            </CardHeader>
            <CardContent>
              <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                {data?.recentErrors?.length ? (
                  data.recentErrors.map((e: any) => (
                    <div
                      key={e.id}
                      className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-mono text-rose-300">{e.category}</span>
                        <span className="text-[10px] text-muted-foreground">
                          {new Date(e.timestamp).toLocaleTimeString()}
                        </span>
                      </div>
                      <div className="text-rose-200 truncate mt-0.5">{e.message}</div>
                    </div>
                  ))
                ) : (
                  <div className="py-6 text-center text-xs text-emerald-400/90">
                    Zero recent server errors logged.
                  </div>
                )}
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {kpis && (
        <StatisticsGrid columns={3}>
          <StatCard
            title="Accepted Friendships"
            value={`${kpis.totalFriendships} pairs`}
            sub={`${kpis.pendingFriendRequests} pending requests`}
            icon={Database}
            accentClass="text-emerald-400"
          />
          <StatCard
            title="Media Footprint"
            value={`${kpis.totalMedia} objects`}
            sub={`${formatBytes(kpis.totalMediaBytes)} total stored`}
            icon={FolderArchive}
            accentClass="text-amber-400"
          />
          <StatCard
            title="Zero-PII Deletion Audits"
            value={`${kpis.deletionAuditsCount} purges`}
            sub="Irreversible hard-delete ledger"
            icon={ShieldAlert}
            accentClass="text-rose-400"
          />
        </StatisticsGrid>
      )}

      <Card>
        <CardHeader>
          <CardTitle>
            <KeyRound className="h-4 w-4 text-primary" />
            Live Generated OTPs (Sign Up &amp; Password Reset)
          </CardTitle>
          <Link href="/otps" className="text-xs font-medium text-primary hover:underline">
            Open OTP Monitor →
          </Link>
        </CardHeader>
        <CardContent>
          {data?.recentOtps?.length ? (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
              {data.recentOtps.map((o: any) => (
                <Card key={o.id} variant="compact" padding="sm" className="space-y-1.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-foreground truncate">
                      {o.user?.displayName || 'New Signup'}
                    </span>
                    <StatusBadge status={o.status} size="sm" />
                  </div>
                  <div className="font-mono text-[11px] text-muted-foreground">{o.phoneNumber}</div>
                  <div className="flex items-center justify-between pt-1">
                    <span className="font-mono text-base font-bold tracking-widest text-primary">
                      {o.otpCode || '••••••'}
                    </span>
                    <span className="text-[10px] text-muted-foreground">{o.purpose}</span>
                  </div>
                </Card>
              ))}
            </div>
          ) : (
            <EmptyState
              title="No OTP codes generated yet"
              description="Any new signup, password reset, or deletion OTP will appear here live."
              className="py-6"
            />
          )}
        </CardContent>
      </Card>
    </AdminShell>
  );
}
