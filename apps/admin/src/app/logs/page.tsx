'use client';

import React, { useEffect, useState } from 'react';
import { io } from 'socket.io-client';
import { Download, Pause, Play, RefreshCw, Trash2 } from 'lucide-react';
import { AdminShell } from '@/components/layout/AdminShell';
import { FilterBar } from '@/components/sections/FilterBar';
import { StatusBadge } from '@/components/shared/StatusBadge';
import { Badge, Button, Card, ConfirmDialog, EmptyState, Select } from '@/components/ui';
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

export default function LogsPage() {
  const { hasPermission } = useAdminAuth();
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [level, setLevel] = useState('ALL');
  const [category, setCategory] = useState('ALL');
  const [search, setSearch] = useState('');
  const [streaming, setStreaming] = useState(true);
  const [socketConnected, setSocketConnected] = useState(false);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);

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
    setConfirmClearOpen(false);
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
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant={socketConnected ? 'success' : 'secondary'} dot dotPulse={socketConnected}>
            {socketConnected ? 'Live Stream' : 'Paused'}
          </Badge>
          <Button variant="secondary" size="sm" onClick={() => setStreaming((s) => !s)}>
            {streaming ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            {streaming ? 'Pause' : 'Resume'}
          </Button>
          <Button variant="secondary" size="sm" onClick={exportJson}>
            <Download className="h-3.5 w-3.5" /> Export
          </Button>
          {hasPermission('logs:clear') && (
            <Button variant="destructive" size="sm" onClick={() => setConfirmClearOpen(true)}>
              <Trash2 className="h-3.5 w-3.5" /> Clear
            </Button>
          )}
        </div>
      }
    >
      <FilterBar
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder="Filter by route, phone, error, message..."
        onSubmit={load}
        submitLabel="Filter"
      >
        <Select value={level} onChange={(e) => setLevel(e.target.value)} aria-label="Filter by log level">
          <option value="ALL">All Levels</option>
          <option value="info">INFO</option>
          <option value="warn">WARN</option>
          <option value="error">ERROR</option>
          <option value="debug">DEBUG</option>
        </Select>
        <Select value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Filter by log category">
          <option value="ALL">All Categories</option>
          <option value="HTTP">HTTP</option>
          <option value="SOCKET">SOCKET</option>
          <option value="CALL">CALL</option>
          <option value="E2EE">E2EE</option>
          <option value="AUTH">AUTH</option>
          <option value="MEDIA">MEDIA</option>
          <option value="ADMIN">ADMIN</option>
          <option value="SYSTEM">SYSTEM</option>
        </Select>
        <Button variant="outline" size="icon" onClick={load} title="Refresh buffer">
          <RefreshCw className="h-3.5 w-3.5" />
        </Button>
      </FilterBar>

      <Card className="bg-[#090f14] font-mono text-xs overflow-hidden">
        <div className="max-h-[68vh] overflow-y-auto divide-y divide-border/60">
          {logs.length === 0 ? (
            <EmptyState title="No matching log entries in buffer." className="py-12 font-sans" />
          ) : (
            logs.map((entry) => (
              <div key={entry.id} className="px-4 py-2.5 hover:bg-white/[0.02] space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-muted-foreground">{new Date(entry.timestamp).toLocaleTimeString()}</span>
                  <StatusBadge status={entry.level} size="sm" />
                  <Badge variant="primary" size="sm" className="rounded">
                    {entry.category}
                  </Badge>
                  {entry.userContext && <span className="text-sky-300">[{entry.userContext}]</span>}
                  <span className="text-foreground break-all">{entry.message}</span>
                </div>
                {entry.metadata && (
                  <pre className="mt-1 rounded-lg bg-black/40 p-2.5 text-[11px] text-slate-300 overflow-x-auto">
                    {JSON.stringify(entry.metadata, null, 2)}
                  </pre>
                )}
              </div>
            ))
          )}
        </div>
      </Card>

      <ConfirmDialog
        open={confirmClearOpen}
        onClose={() => setConfirmClearOpen(false)}
        onConfirm={clearLogs}
        title="Clear Debug Log Buffer"
        description="Clear all in-memory log entries from the live debugging buffer?"
        confirmLabel="Clear Buffer"
      />
    </AdminShell>
  );
}
