'use client';

import React, { useEffect, useState } from 'react';
import { io } from 'socket.io-client';
import { Download, Pause, Play, RefreshCw, Trash2 } from 'lucide-react';
import { AdminShell } from '@/components/AdminShell';
import { useAdminAuth } from '@/context/AdminAuthContext';
import { SOCKET_URL, adminFetch, getAdminToken } from '@/lib/api';

interface LogEntry {
  id: string;
  timestamp: string;
  level: 'info' | 'warn' | 'error' | 'debug';
  category: string;
  message: string;
  method?: string;
  url?: string;
  statusCode?: number;
  durationMs?: number;
  userContext?: string;
  metadata?: Record<string, any>;
}

const LEVEL_STYLES: Record<string, string> = {
  info: 'bg-sky-500/20 text-sky-300',
  warn: 'bg-amber-500/20 text-amber-300',
  error: 'bg-rose-500/20 text-rose-300',
  debug: 'bg-violet-500/20 text-violet-300',
};

export default function LogsPage() {
  const { hasPermission } = useAdminAuth();
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [level, setLevel] = useState('ALL');
  const [category, setCategory] = useState('ALL');
  const [search, setSearch] = useState('');
  const [streaming, setStreaming] = useState(true);
  const [socketConnected, setSocketConnected] = useState(false);

  const load = async () => {
    const q = new URLSearchParams({ level, category, search, limit: '300' }).toString();
    const data = await adminFetch<{ entries: LogEntry[] }>(`/logs?${q}`);
    setLogs(data.entries);
  };

  useEffect(() => {
    load();
  }, [level, category]);

  useEffect(() => {
    if (!streaming) return;
    const token = getAdminToken();
    if (!token) return;

    const socket = io(SOCKET_URL, { auth: { token }, transports: ['websocket', 'polling'] });
    socket.on('connect', () => setSocketConnected(true));
    socket.on('disconnect', () => setSocketConnected(false));
    socket.on('admin:log', (entry: LogEntry) => {
      if (level !== 'ALL' && entry.level !== level) return;
      if (category !== 'ALL' && entry.category !== category) return;
      if (search.trim() && !JSON.stringify(entry).toLowerCase().includes(search.trim().toLowerCase())) return;
      setLogs((prev) => [entry, ...prev].slice(0, 400));
    });

    return () => {
      socket.disconnect();
      setSocketConnected(false);
    };
  }, [streaming, level, category, search]);

  const clearLogs = async () => {
    await adminFetch('/logs', { method: 'DELETE' });
    load();
  };

  const exportJson = () => {
    const blob = new Blob([JSON.stringify(logs, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `zookd-debug-logs-${new Date().toISOString().slice(0, 19)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <AdminShell
      title="Live Debugging Logs Console"
      subtitle="Real-time HTTP, Socket.IO, Call Signaling, E2EE & Error stream"
      actions={
        <div className="flex items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium ${
              socketConnected ? 'bg-emerald-500/20 text-emerald-300' : 'bg-slate-700 text-slate-300'
            }`}
          >
            <span className={`h-2 w-2 rounded-full ${socketConnected ? 'bg-emerald-400 animate-pulse' : 'bg-slate-400'}`} />
            {socketConnected ? 'Live Stream' : 'Paused'}
          </span>
          <button
            onClick={() => setStreaming((s) => !s)}
            className="flex items-center gap-1 rounded-lg border border-zookd-border bg-zookd-card px-2.5 py-1.5 text-xs"
          >
            {streaming ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            {streaming ? 'Pause' : 'Resume'}
          </button>
          <button
            onClick={exportJson}
            className="flex items-center gap-1 rounded-lg border border-zookd-border bg-zookd-card px-2.5 py-1.5 text-xs"
          >
            <Download className="h-3.5 w-3.5" /> Export
          </button>
          {hasPermission('logs:clear') && (
            <button
              onClick={clearLogs}
              className="flex items-center gap-1 rounded-lg border border-rose-500/40 bg-rose-500/10 px-2.5 py-1.5 text-xs text-rose-300"
            >
              <Trash2 className="h-3.5 w-3.5" /> Clear
            </button>
          )}
        </div>
      }
    >
      <div className="flex flex-wrap gap-3">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            load();
          }}
          className="flex flex-1 min-w-[220px] gap-2"
        >
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by route, phone, error, message..."
            className="flex-1 rounded-lg border border-zookd-border bg-zookd-panel px-3 py-2 text-sm focus:border-zookd-accent focus:outline-none"
          />
          <button type="submit" className="rounded-lg bg-zookd-accent px-3 py-2 text-xs font-semibold text-slate-950">
            <RefreshCw className="h-4 w-4" />
          </button>
        </form>
        <select value={level} onChange={(e) => setLevel(e.target.value)} className="rounded-lg border border-zookd-border bg-zookd-panel px-3 py-2 text-sm">
          <option value="ALL">All Levels</option>
          <option value="info">INFO</option>
          <option value="warn">WARN</option>
          <option value="error">ERROR</option>
          <option value="debug">DEBUG</option>
        </select>
        <select value={category} onChange={(e) => setCategory(e.target.value)} className="rounded-lg border border-zookd-border bg-zookd-panel px-3 py-2 text-sm">
          <option value="ALL">All Categories</option>
          <option value="HTTP">HTTP</option>
          <option value="SOCKET">SOCKET</option>
          <option value="CALL">CALL</option>
          <option value="E2EE">E2EE</option>
          <option value="AUTH">AUTH</option>
          <option value="MEDIA">MEDIA</option>
          <option value="ADMIN">ADMIN</option>
          <option value="SYSTEM">SYSTEM</option>
        </select>
      </div>

      <div className="rounded-xl border border-zookd-border bg-[#090f14] font-mono text-xs overflow-hidden">
        <div className="max-h-[68vh] overflow-y-auto divide-y divide-zookd-border/60">
          {logs.length === 0 ? (
            <div className="p-8 text-center text-zookd-muted">No matching log entries in buffer.</div>
          ) : (
            logs.map((entry) => (
              <div key={entry.id} className="px-4 py-2.5 hover:bg-white/[0.02] space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-zookd-muted">{new Date(entry.timestamp).toLocaleTimeString()}</span>
                  <span className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${LEVEL_STYLES[entry.level] || ''}`}>
                    {entry.level}
                  </span>
                  <span className="rounded bg-zookd-card px-1.5 py-0.5 text-[10px] text-emerald-300">{entry.category}</span>
                  {entry.userContext && <span className="text-sky-300">[{entry.userContext}]</span>}
                  <span className="text-zookd-text break-all">{entry.message}</span>
                </div>
                {entry.metadata && (
                  <pre className="mt-1 rounded bg-black/40 p-2 text-[11px] text-slate-300 overflow-x-auto">
                    {JSON.stringify(entry.metadata, null, 2)}
                  </pre>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </AdminShell>
  );
}
