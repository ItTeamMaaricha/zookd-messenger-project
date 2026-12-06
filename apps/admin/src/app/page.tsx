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
import { AdminShell } from '@/components/AdminShell';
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
        <button
          onClick={load}
          className="flex items-center gap-1.5 rounded-lg border border-zookd-border bg-zookd-card px-3 py-1.5 text-xs font-medium hover:bg-zookd-hover"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      }
    >
      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-4 text-sm text-rose-300">{error}</div>
      )}

      {kpis && (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          <StatCard
            title="Messenger Users"
            value={kpis.totalUsers}
            sub={`${kpis.onlineUsers} online • ${kpis.suspendedUsers} suspended`}
            icon={Users}
            accent="text-emerald-400"
          />
          <StatCard
            title="Conversations & Messages"
            value={kpis.totalMessages}
            sub={`${kpis.totalConversations} chats (${kpis.groupConversations} groups) • ${kpis.encryptedMessages} E2EE`}
            icon={MessageSquare}
            accent="text-sky-400"
          />
          <StatCard
            title="Voice Calls (P2P + SFU)"
            value={kpis.totalCalls}
            sub={`${kpis.activeCalls} active • ${kpis.sfuCalls} SFU group sessions`}
            icon={PhoneCall}
            accent="text-violet-400"
          />
          <StatCard
            title="Active OTPs & Devices"
            value={`${kpis.activeOtpsCount ?? 0} OTPs`}
            sub={`${kpis.activeDevices}/${kpis.totalDevices} E2EE devices • ${formatBytes(kpis.totalMediaBytes)}`}
            icon={KeyRound}
            accent="text-amber-400"
          />
        </div>
      )}

      {sys && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="rounded-xl border border-zookd-border bg-zookd-panel p-5 space-y-3">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <Server className="h-4 w-4 text-zookd-accent" />
              Runtime & Infrastructure
            </div>
            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <InfoPill label="Node.js" value={sys.nodeVersion} />
              <InfoPill label="Uptime" value={formatDuration(sys.uptimeSeconds)} />
              <InfoPill label="Memory (RSS / Heap)" value={`${sys.rssMb} / ${sys.heapUsedMb} MB`} />
              <InfoPill label="Socket.IO" value={sys.socketOnline ? 'Online' : 'Offline'} ok={sys.socketOnline} />
              <InfoPill label="Storage Driver" value={sys.storageDriver.toUpperCase()} />
              <InfoPill label="SMS Provider" value={sys.smsProvider.toUpperCase()} />
              <InfoPill label="Redis" value={sys.redisEnabled ? 'Enabled' : 'In-Memory'} />
              <InfoPill label="LiveKit SFU" value={sys.livekitConfigured ? 'Configured' : 'Not Set'} ok={sys.livekitConfigured} />
            </div>
          </div>

          <div className="rounded-xl border border-zookd-border bg-zookd-panel p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <Activity className="h-4 w-4 text-sky-400" />
                Recent Admin Actions
              </div>
              <Link href="/audit" className="text-xs text-zookd-accent hover:underline">
                View all
              </Link>
            </div>
            <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
              {data?.recentAudits?.length ? (
                data.recentAudits.map((a: any) => (
                  <div key={a.id} className="rounded-lg bg-zookd-card px-3 py-2 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-zookd-text">{a.action}</span>
                      <span className="text-[10px] text-zookd-muted">
                        {new Date(a.createdAt).toLocaleTimeString()}
                      </span>
                    </div>
                    <div className="text-zookd-muted truncate mt-0.5">
                      {a.adminEmail} ({a.adminRole}) • {a.targetType}
                    </div>
                  </div>
                ))
              ) : (
                <div className="text-xs text-zookd-muted py-6 text-center">No admin actions recorded yet.</div>
              )}
            </div>
          </div>

          <div className="rounded-xl border border-zookd-border bg-zookd-panel p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <AlertTriangle className="h-4 w-4 text-rose-400" />
                Recent Server Errors
              </div>
              <Link href="/logs" className="text-xs text-zookd-accent hover:underline">
                Live Console
              </Link>
            </div>
            <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
              {data?.recentErrors?.length ? (
                data.recentErrors.map((e: any) => (
                  <div key={e.id} className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-rose-300">{e.category}</span>
                      <span className="text-[10px] text-zookd-muted">{new Date(e.timestamp).toLocaleTimeString()}</span>
                    </div>
                    <div className="text-rose-200 truncate mt-0.5">{e.message}</div>
                  </div>
                ))
              ) : (
                <div className="text-xs text-emerald-400/80 py-6 text-center">Zero recent server errors logged.</div>
              )}
            </div>
          </div>
        </div>
      )}

      {kpis && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="rounded-xl border border-zookd-border bg-zookd-panel p-4 flex items-center gap-3">
            <Database className="h-5 w-5 text-emerald-400 shrink-0" />
            <div>
              <div className="text-xs text-zookd-muted">Accepted Friendships</div>
              <div className="text-sm font-semibold">
                {kpis.totalFriendships} pairs ({kpis.pendingFriendRequests} pending requests)
              </div>
            </div>
          </div>
          <div className="rounded-xl border border-zookd-border bg-zookd-panel p-4 flex items-center gap-3">
            <FolderArchive className="h-5 w-5 text-amber-400 shrink-0" />
            <div>
              <div className="text-xs text-zookd-muted">Media Footprint</div>
              <div className="text-sm font-semibold">
                {kpis.totalMedia} objects ({formatBytes(kpis.totalMediaBytes)})
              </div>
            </div>
          </div>
          <div className="rounded-xl border border-zookd-border bg-zookd-panel p-4 flex items-center gap-3">
            <ShieldAlert className="h-5 w-5 text-rose-400 shrink-0" />
            <div>
              <div className="text-xs text-zookd-muted">Zero-PII Deletion Audits</div>
              <div className="text-sm font-semibold">{kpis.deletionAuditsCount} completed purges</div>
            </div>
          </div>
        </div>
      )}

      {/* Live Generated OTPs Panel */}
      <div className="rounded-xl border border-zookd-border bg-zookd-panel p-5 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <KeyRound className="h-4 w-4 text-zookd-accent" />
            Live Generated OTPs (Sign Up &amp; Password Reset)
          </div>
          <Link href="/otps" className="text-xs text-zookd-accent hover:underline">
            Open OTP Monitor →
          </Link>
        </div>
        {data?.recentOtps?.length ? (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
            {data.recentOtps.map((o: any) => (
              <div key={o.id} className="rounded-lg border border-zookd-border bg-zookd-card p-3 text-xs space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-zookd-text truncate">
                    {o.user?.displayName || 'New Signup'}
                  </span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                      o.status === 'ACTIVE'
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : 'bg-slate-500/20 text-slate-300'
                    }`}
                  >
                    {o.status}
                  </span>
                </div>
                <div className="font-mono text-[11px] text-zookd-muted">{o.phoneNumber}</div>
                <div className="flex items-center justify-between pt-1">
                  <span className="font-mono text-base font-bold tracking-widest text-zookd-accent">
                    {o.otpCode || '••••••'}
                  </span>
                  <span className="text-[10px] text-zookd-muted">{o.purpose}</span>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="text-xs text-zookd-muted py-4 text-center">
            No OTP codes generated yet. Any new signup, password reset, or deletion OTP will appear here live.
          </div>
        )}
      </div>
    </AdminShell>
  );
}

function StatCard({
  title,
  value,
  sub,
  icon: Icon,
  accent,
}: {
  title: string;
  value: string | number;
  sub: string;
  icon: React.ComponentType<{ className?: string }>;
  accent: string;
}) {
  return (
    <div className="rounded-xl border border-zookd-border bg-zookd-panel p-5">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-zookd-muted">{title}</span>
        <Icon className={`h-4 w-4 ${accent}`} />
      </div>
      <div className="mt-2 text-2xl font-bold tracking-tight text-zookd-text">{value}</div>
      <div className="mt-1 text-xs text-zookd-muted truncate">{sub}</div>
    </div>
  );
}

function InfoPill({ label, value, ok }: { label: string; value: string; ok?: boolean }) {
  return (
    <div className="rounded-lg bg-zookd-card px-3 py-2">
      <div className="text-[10px] uppercase tracking-wider text-zookd-muted">{label}</div>
      <div className={`mt-0.5 font-medium ${ok === true ? 'text-emerald-400' : ok === false ? 'text-amber-400' : 'text-zookd-text'}`}>
        {value}
      </div>
    </div>
  );
}
