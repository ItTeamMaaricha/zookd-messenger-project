'use client';

import React, { useEffect, useState } from 'react';
import { PhoneOff, RefreshCw } from 'lucide-react';
import { AdminShell } from '@/components/AdminShell';
import { useAdminAuth } from '@/context/AdminAuthContext';
import { adminFetch, formatDuration } from '@/lib/api';

export default function CallsPage() {
  const { hasPermission } = useAdminAuth();
  const [calls, setCalls] = useState<any[]>([]);
  const [mode, setMode] = useState('ALL');
  const [status, setStatus] = useState('ALL');
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const q = new URLSearchParams({ mode, status, limit: '50' }).toString();
      const data = await adminFetch<{ calls: any[] }>(`/calls?${q}`);
      setCalls(data.calls);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [mode, status]);

  const forceEnd = async (id: string) => {
    await adminFetch(`/calls/${id}/force-end`, { method: 'POST' });
    load();
  };

  return (
    <AdminShell
      title="Voice Calls & SFU Monitor"
      subtitle="WebRTC P2P & LiveKit SFU group audio sessions"
      actions={
        <button onClick={load} className="flex items-center gap-1.5 rounded-lg border border-zookd-border bg-zookd-card px-3 py-1.5 text-xs">
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
        </button>
      }
    >
      <div className="flex flex-wrap gap-3">
        <select value={mode} onChange={(e) => setMode(e.target.value)} className="rounded-lg border border-zookd-border bg-zookd-panel px-3 py-2 text-sm">
          <option value="ALL">All Modes</option>
          <option value="P2P">WebRTC P2P</option>
          <option value="SFU_GROUP">LiveKit SFU Group</option>
        </select>
        <select value={status} onChange={(e) => setStatus(e.target.value)} className="rounded-lg border border-zookd-border bg-zookd-panel px-3 py-2 text-sm">
          <option value="ALL">All Statuses</option>
          <option value="INITIATING">INITIATING</option>
          <option value="RINGING">RINGING</option>
          <option value="CONNECTED">CONNECTED</option>
          <option value="ENDED">ENDED</option>
          <option value="MISSED">MISSED</option>
          <option value="REJECTED">REJECTED</option>
        </select>
      </div>

      <div className="overflow-x-auto rounded-xl border border-zookd-border bg-zookd-panel">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-zookd-border bg-zookd-card text-xs uppercase text-zookd-muted">
            <tr>
              <th className="px-4 py-3">Caller → Recipient</th>
              <th className="px-4 py-3">Mode</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Duration</th>
              <th className="px-4 py-3">Started</th>
              <th className="px-4 py-3 text-right">Control</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zookd-border">
            {calls.map((c) => {
              const active = ['INITIATING', 'RINGING', 'CONNECTING', 'CONNECTED'].includes(c.status);
              return (
                <tr key={c.id} className="hover:bg-zookd-card/50">
                  <td className="px-4 py-3 text-xs">
                    <span className="font-medium text-zookd-text">{c.caller?.profile?.displayName || c.caller?.phoneNumber}</span>
                    {' → '}
                    <span className="font-medium text-zookd-text">{c.recipient?.profile?.displayName || c.recipient?.phoneNumber}</span>
                  </td>
                  <td className="px-4 py-3 text-xs font-mono">{c.mode}</td>
                  <td className="px-4 py-3">
                    <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${active ? 'bg-emerald-500/20 text-emerald-300' : 'bg-slate-700/60 text-slate-300'}`}>
                      {c.status}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-xs">{formatDuration(c.durationSeconds)}</td>
                  <td className="px-4 py-3 text-xs text-zookd-muted">{new Date(c.createdAt).toLocaleString()}</td>
                  <td className="px-4 py-3 text-right">
                    {active && hasPermission('calls:control') && (
                      <button
                        onClick={() => forceEnd(c.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-rose-500/40 px-2.5 py-1 text-xs text-rose-300 hover:bg-rose-500/10"
                      >
                        <PhoneOff className="h-3 w-3" /> Force End
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </AdminShell>
  );
}
