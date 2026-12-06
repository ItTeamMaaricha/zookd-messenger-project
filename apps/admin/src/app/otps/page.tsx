'use client';

import React, { useEffect, useState } from 'react';
import { io } from 'socket.io-client';
import { Check, Copy, KeyRound, RefreshCw, Search, ShieldCheck, UserPlus } from 'lucide-react';
import { AdminShell } from '@/components/AdminShell';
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

const PURPOSE_META: Record<string, { label: string; badge: string }> = {
  AUTH: { label: 'Sign Up / Verification', badge: 'bg-sky-500/20 text-sky-300 border-sky-500/40' },
  RESET_PASSWORD: { label: 'Forgot / Reset Password', badge: 'bg-amber-500/20 text-amber-300 border-amber-500/40' },
  ACCOUNT_DELETION: { label: 'Account Deletion', badge: 'bg-rose-500/20 text-rose-300 border-rose-500/40' },
};

const STATUS_META: Record<string, string> = {
  ACTIVE: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
  USED: 'bg-slate-500/20 text-slate-300 border-slate-500/40',
  EXPIRED: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
  SUPERSEDED: 'bg-zinc-500/20 text-zinc-400 border-zinc-500/40',
};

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

  return (
    <AdminShell
      title="OTP Verification Monitor"
      subtitle="Live visibility into all generated verification codes across Sign Up, Forgot Password & Deletion"
      actions={
        <div className="flex items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium ${
              socketConnected
                ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                : 'border-amber-500/40 bg-amber-500/15 text-amber-300'
            }`}
          >
            <span className={`h-1.5 w-1.5 rounded-full ${socketConnected ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'}`} />
            {socketConnected ? 'Live Stream Active' : 'Connecting...'}
          </span>
          <button
            onClick={load}
            className="flex items-center gap-1.5 rounded-lg border border-zookd-border bg-zookd-card px-3 py-1.5 text-xs font-medium hover:bg-zookd-hover"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      }
    >
      {/* Summary Bar */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-xl border border-zookd-border bg-zookd-panel p-4 flex items-center gap-3">
          <KeyRound className="h-5 w-5 text-emerald-400 shrink-0" />
          <div>
            <div className="text-xs text-zookd-muted">Active Valid OTPs</div>
            <div className="text-lg font-bold text-zookd-text">{activeCount}</div>
          </div>
        </div>
        <div className="rounded-xl border border-zookd-border bg-zookd-panel p-4 flex items-center gap-3">
          <ShieldCheck className="h-5 w-5 text-sky-400 shrink-0" />
          <div>
            <div className="text-xs text-zookd-muted">Matching OTP Logs</div>
            <div className="text-lg font-bold text-zookd-text">{total}</div>
          </div>
        </div>
        <div className="rounded-xl border border-zookd-border bg-zookd-panel p-4 flex items-center gap-3">
          <UserPlus className="h-5 w-5 text-amber-400 shrink-0" />
          <div>
            <div className="text-xs text-zookd-muted">Tracked Flows</div>
            <div className="text-xs font-medium text-zookd-text">Sign Up • Password Reset • Deletion</div>
          </div>
        </div>
      </div>

      {/* Filters */}
      <div className="rounded-xl border border-zookd-border bg-zookd-panel p-4 flex flex-wrap gap-3 items-center">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="h-4 w-4 text-zookd-muted absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && load()}
            placeholder="Search phone number, user name, @username, or OTP code..."
            className="w-full rounded-lg border border-zookd-border bg-zookd-card pl-9 pr-3 py-2 text-xs text-zookd-text outline-none focus:border-zookd-accent"
          />
        </div>

        <select
          value={purpose}
          onChange={(e) => setPurpose(e.target.value)}
          className="rounded-lg border border-zookd-border bg-zookd-card px-3 py-2 text-xs text-zookd-text outline-none"
        >
          <option value="ALL">All Purposes</option>
          <option value="AUTH">Account Sign Up (AUTH)</option>
          <option value="RESET_PASSWORD">Forgot Password (RESET_PASSWORD)</option>
          <option value="ACCOUNT_DELETION">Account Deletion</option>
        </select>

        <select
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          className="rounded-lg border border-zookd-border bg-zookd-card px-3 py-2 text-xs text-zookd-text outline-none"
        >
          <option value="ALL">All Statuses</option>
          <option value="ACTIVE">Active (Unused)</option>
          <option value="USED">Used / Verified</option>
          <option value="EXPIRED">Expired</option>
          <option value="SUPERSEDED">Superseded</option>
        </select>

        <button
          onClick={load}
          className="rounded-lg bg-zookd-accent px-4 py-2 text-xs font-semibold text-slate-950 hover:opacity-90"
        >
          Apply
        </button>
      </div>

      {/* OTP Table */}
      <div className="rounded-xl border border-zookd-border bg-zookd-panel overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-zookd-border bg-zookd-card text-[11px] uppercase tracking-wider text-zookd-muted">
              <tr>
                <th className="px-4 py-3">User & Phone</th>
                <th className="px-4 py-3">Generated OTP</th>
                <th className="px-4 py-3">Purpose</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Expires In</th>
                <th className="px-4 py-3">Generated At</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zookd-border">
              {otps.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-zookd-muted">
                    {loading ? 'Loading OTP logs...' : 'No OTP records match the current filters.'}
                  </td>
                </tr>
              ) : (
                otps.map((o) => {
                  const effectiveStatus =
                    o.status === 'ACTIVE' && new Date(o.expiresAt).getTime() <= nowMs ? 'EXPIRED' : o.status;
                  const purposeMeta = PURPOSE_META[o.purpose] || {
                    label: o.purpose,
                    badge: 'bg-zinc-500/20 text-zinc-300 border-zinc-500/40',
                  };
                  const statusClass = STATUS_META[effectiveStatus] || STATUS_META.USED;

                  return (
                    <tr key={o.id} className="hover:bg-zookd-hover/40">
                      <td className="px-4 py-3">
                        <div className="font-semibold text-zookd-text">
                          {o.user?.displayName || 'Unregistered / New Signup'}
                        </div>
                        <div className="text-[11px] text-zookd-muted font-mono">
                          {o.phoneNumber}
                          {o.user?.username ? ` • @${o.user.username}` : ''}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        {o.otpCode ? (
                          <div className="inline-flex items-center gap-2 rounded-lg border border-zookd-accent/40 bg-zookd-accent/10 px-2.5 py-1">
                            <span className="font-mono text-sm font-bold tracking-widest text-zookd-accent">
                              {o.otpCode}
                            </span>
                            <button
                              onClick={() => handleCopy(o.id, o.otpCode)}
                              className="text-zookd-muted hover:text-zookd-text"
                              title="Copy OTP"
                            >
                              {copiedId === o.id ? (
                                <Check className="h-3.5 w-3.5 text-emerald-400" />
                              ) : (
                                <Copy className="h-3.5 w-3.5" />
                              )}
                            </button>
                          </div>
                        ) : (
                          <span className="text-zookd-muted italic">Hashed (legacy)</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <span className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-medium ${purposeMeta.badge}`}>
                          {purposeMeta.label}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <span className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-medium ${statusClass}`}>
                          {effectiveStatus}
                        </span>
                        {o.attempts > 0 && (
                          <div className="text-[10px] text-amber-400 mt-0.5">{o.attempts} failed attempts</div>
                        )}
                      </td>
                      <td className="px-4 py-3 font-mono text-zookd-text">{formatCountdown(o)}</td>
                      <td className="px-4 py-3 text-zookd-muted">
                        <div>{new Date(o.createdAt).toLocaleString()}</div>
                        {o.usedAt && (
                          <div className="text-[10px] text-emerald-400">
                            Used {new Date(o.usedAt).toLocaleTimeString()}
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </AdminShell>
  );
}
