'use client';

import React, { useEffect, useState } from 'react';
import { io } from 'socket.io-client';
import { Check, Copy, KeyRound, RefreshCw, ShieldCheck, UserPlus } from 'lucide-react';
import { AdminShell } from '@/components/layout/AdminShell';
import { FilterBar } from '@/components/sections/FilterBar';
import { StatCard, StatisticsGrid } from '@/components/sections/StatCard';
import { StatusBadge } from '@/components/shared/StatusBadge';
import { Badge, Button, DataTable, type DataTableColumn, Select } from '@/components/ui';
import { SOCKET_URL, adminFetch, getAdminToken } from '@/lib/api';

interface AdminOtpRecord {
  id: string;
  phoneNumber: string;
  otpCode: string | null;
  purpose: string;
  status: string;
  attempts: number;
  userId: string | null;
  user: {
    id: string;
    phoneNumber: string;
    displayName: string | null;
    username: string | null;
  } | null;
  expiresAt: string;
  usedAt: string | null;
  createdAt: string;
}

export default function OtpsPage() {
  const [otps, setOtps] = useState<AdminOtpRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [activeCount, setActiveCount] = useState(0);
  const [purpose, setPurpose] = useState('ALL');
  const [status, setStatus] = useState('ALL');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [socketConnected, setSocketConnected] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const load = async () => {
    setLoading(true);
    try {
      const q = new URLSearchParams({
        purpose,
        status,
        search,
        limit: '100',
      }).toString();
      const data = await adminFetch<{ otps: AdminOtpRecord[]; total: number; activeCount: number }>(`/otps?${q}`);
      setOtps(data.otps || []);
      setTotal(data.total || 0);
      setActiveCount(data.activeCount || 0);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [purpose, status]);

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    const token = getAdminToken();
    if (!token) return;

    const socket = io(SOCKET_URL, { auth: { token }, transports: ['websocket', 'polling'] });
    socket.on('connect', () => setSocketConnected(true));
    socket.on('disconnect', () => setSocketConnected(false));
    socket.on('admin:otp', (entry: AdminOtpRecord) => {
      if (purpose !== 'ALL' && entry.purpose !== purpose) return;
      if (status !== 'ALL' && entry.status !== status) return;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        const hay = `${entry.phoneNumber} ${entry.otpCode || ''} ${entry.user?.displayName || ''} ${entry.user?.username || ''}`.toLowerCase();
        if (!hay.includes(q)) return;
      }
      setOtps((prev) => {
        const exists = prev.some((item) => item.id === entry.id);
        if (exists) {
          return prev.map((item) => (item.id === entry.id ? entry : item));
        }
        return [entry, ...prev].slice(0, 100);
      });
      if (entry.status === 'ACTIVE') {
        setActiveCount((c) => c + 1);
      }
    });

    return () => {
      socket.disconnect();
      setSocketConnected(false);
    };
  }, [purpose, status, search]);

  const handleCopy = async (id: string, code: string | null) => {
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code);
      setCopiedId(id);
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1500);
    } catch {}
  };

  const formatCountdown = (record: AdminOtpRecord) => {
    const effective =
      record.status === 'ACTIVE' && new Date(record.expiresAt).getTime() <= nowMs ? 'EXPIRED' : record.status;
    if (effective !== 'ACTIVE') return '—';
    const secLeft = Math.max(0, Math.floor((new Date(record.expiresAt).getTime() - nowMs) / 1000));
    const m = Math.floor(secLeft / 60);
    const s = secLeft % 60;
    return `${m}:${String(s).padStart(2, '0')}`;
  };

  const columns: DataTableColumn<AdminOtpRecord>[] = [
    {
      key: 'user',
      header: 'User & Phone',
      render: (o) => (
        <div>
          <div className="font-semibold text-foreground">{o.user?.displayName || 'Unregistered / New Signup'}</div>
          <div className="text-[11px] text-muted-foreground font-mono">
            {o.phoneNumber}
            {o.user?.username ? ` • @${o.user.username}` : ''}
          </div>
        </div>
      ),
    },
    {
      key: 'code',
      header: 'Generated OTP',
      render: (o) =>
        o.otpCode ? (
          <div className="inline-flex items-center gap-2 rounded-lg border border-primary/40 bg-primary/10 px-2.5 py-1">
            <span className="font-mono text-sm font-bold tracking-widest text-primary">{o.otpCode}</span>
            <Button
              variant="ghost"
              size="icon"
              className="h-6 w-6"
              onClick={() => handleCopy(o.id, o.otpCode)}
              title="Copy OTP"
            >
              {copiedId === o.id ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
            </Button>
          </div>
        ) : (
          <span className="text-muted-foreground italic">Hashed (legacy)</span>
        ),
    },
    {
      key: 'purpose',
      header: 'Purpose',
      render: (o) => <StatusBadge status={o.purpose} />,
    },
    {
      key: 'status',
      header: 'Status',
      render: (o) => {
        const effectiveStatus =
          o.status === 'ACTIVE' && new Date(o.expiresAt).getTime() <= nowMs ? 'EXPIRED' : o.status;
        return (
          <div>
            <StatusBadge status={effectiveStatus} />
            {o.attempts > 0 && (
              <div className="text-[10px] text-amber-400 mt-0.5">{o.attempts} failed attempts</div>
            )}
          </div>
        );
      },
    },
    {
      key: 'expires',
      header: 'Expires In',
      render: (o) => <span className="font-mono text-foreground">{formatCountdown(o)}</span>,
    },
    {
      key: 'created',
      header: 'Generated At',
      render: (o) => (
        <div className="text-muted-foreground">
          <div>{new Date(o.createdAt).toLocaleString()}</div>
          {o.usedAt && <div className="text-[10px] text-emerald-400">Used {new Date(o.usedAt).toLocaleTimeString()}</div>}
        </div>
      ),
    },
  ];

  return (
    <AdminShell
      title="OTP Verification Monitor"
      subtitle="Live visibility into all generated verification codes across Sign Up, Forgot Password & Deletion"
      actions={
        <div className="flex items-center gap-2">
          <Badge variant={socketConnected ? 'success' : 'warning'} dot dotPulse={socketConnected}>
            {socketConnected ? 'Live Stream Active' : 'Connecting...'}
          </Badge>
          <Button variant="secondary" size="sm" onClick={load} loading={loading}>
            {!loading && <RefreshCw className="h-3.5 w-3.5" />}
            Refresh
          </Button>
        </div>
      }
    >
      <StatisticsGrid columns={3}>
        <StatCard title="Active Valid OTPs" value={activeCount} icon={KeyRound} accentClass="text-emerald-400" />
        <StatCard title="Matching OTP Logs" value={total} icon={ShieldCheck} accentClass="text-sky-400" />
        <StatCard
          title="Tracked Flows"
          value="3 Auth Flows"
          sub="Sign Up • Password Reset • Deletion"
          icon={UserPlus}
          accentClass="text-amber-400"
        />
      </StatisticsGrid>

      <FilterBar
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search phone number, user name, @username, or OTP code..."
        onSubmit={load}
        submitLabel="Apply"
      >
        <Select value={purpose} onChange={(e) => setPurpose(e.target.value)} aria-label="Filter by purpose">
          <option value="ALL">All Purposes</option>
          <option value="AUTH">Account Sign Up (AUTH)</option>
          <option value="RESET_PASSWORD">Forgot Password (RESET_PASSWORD)</option>
          <option value="ACCOUNT_DELETION">Account Deletion</option>
        </Select>
        <Select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Filter by status">
          <option value="ALL">All Statuses</option>
          <option value="ACTIVE">Active (Unused)</option>
          <option value="USED">Used / Verified</option>
          <option value="EXPIRED">Expired</option>
          <option value="SUPERSEDED">Superseded</option>
        </Select>
      </FilterBar>

      <DataTable
        columns={columns}
        data={otps}
        rowKey={(o) => o.id}
        loading={loading}
        emptyTitle="No OTP records found"
        emptyDescription="No OTP records match the current filters."
      />
    </AdminShell>
  );
}
