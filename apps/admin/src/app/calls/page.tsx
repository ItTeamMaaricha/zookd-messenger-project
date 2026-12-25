'use client';

import React, { useEffect, useState } from 'react';
import { PhoneOff, RefreshCw } from 'lucide-react';
import { AdminShell } from '@/components/layout/AdminShell';
import { FilterBar } from '@/components/sections/FilterBar';
import { StatusBadge } from '@/components/shared/StatusBadge';
import { Badge, Button, DataTable, type DataTableColumn, Select } from '@/components/ui';
import { useAdminAuth } from '@/context/AdminAuthContext';
import { adminFetch, formatDuration } from '@/lib/api';

export default function CallsPage() {
  const { hasPermission } = useAdminAuth();
  const [calls, setCalls] = useState<any[]>([]);
  const [mode, setMode] = useState('ALL');
  const [callType, setCallType] = useState('ALL');
  const [status, setStatus] = useState('ALL');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const q = new URLSearchParams({ mode, callType, status, limit: '50' }).toString();
      const data = await adminFetch<{ calls: any[] }>(`/calls?${q}`);
      setCalls(data.calls);
    } catch (err: any) {
      setError(err?.message || 'Unable to load call sessions');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [mode, callType, status]);

  const forceEnd = async (id: string) => {
    await adminFetch(`/calls/${id}/force-end`, { method: 'POST' });
    load();
  };

  const columns: DataTableColumn<any>[] = [
    {
      key: 'participants',
      header: 'Caller → Recipient',
      render: (c) => (
        <div className="text-foreground">
          <span className="font-medium">{c.caller?.profile?.displayName || c.caller?.phoneNumber}</span>
          <span className="text-muted-foreground"> → </span>
          <span className="font-medium">{c.recipient?.profile?.displayName || c.recipient?.phoneNumber}</span>
        </div>
      ),
    },
    {
      key: 'mode',
      header: 'Mode & Type',
      render: (c) => (
        <div className="flex items-center gap-1.5">
          <Badge variant="outline" size="sm" className="font-mono">
            {c.mode}
          </Badge>
          <Badge variant={c.callType === 'VIDEO' ? 'default' : 'secondary'} size="sm">
            {c.callType || 'AUDIO'}
          </Badge>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (c) => <StatusBadge status={c.status} />,
    },
    {
      key: 'duration',
      header: 'Duration',
      render: (c) => <span className="text-foreground">{formatDuration(c.durationSeconds)}</span>,
    },
    {
      key: 'started',
      header: 'Started',
      render: (c) => <span className="text-muted-foreground">{new Date(c.createdAt).toLocaleString()}</span>,
    },
    {
      key: 'control',
      header: 'Control',
      align: 'right',
      render: (c) => {
        const active = ['INITIATING', 'RINGING', 'CONNECTING', 'CONNECTED'].includes(c.status);
        if (!active || !hasPermission('calls:control')) return null;
        return (
          <Button variant="destructive" size="xs" onClick={() => forceEnd(c.id)}>
            <PhoneOff className="h-3 w-3" /> Force End
          </Button>
        );
      },
    },
  ];

  return (
    <AdminShell
      title="Voice & Video Calls Monitor"
      subtitle="WebRTC P2P & LiveKit SFU voice/video conferencing sessions"
      actions={
        <Button variant="secondary" size="sm" onClick={load} loading={loading}>
          {!loading && <RefreshCw className="h-3.5 w-3.5" />}
          Refresh
        </Button>
      }
    >
      <FilterBar>
        <Select value={mode} onChange={(e) => setMode(e.target.value)} aria-label="Filter by call mode">
          <option value="ALL">All Modes</option>
          <option value="P2P">WebRTC P2P</option>
          <option value="SFU_GROUP">LiveKit SFU Group</option>
        </Select>
        <Select value={callType} onChange={(e) => setCallType(e.target.value)} aria-label="Filter by media type">
          <option value="ALL">All Media Types</option>
          <option value="AUDIO">Audio Only</option>
          <option value="VIDEO">Video Conference</option>
        </Select>
        <Select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Filter by call status">
          <option value="ALL">All Statuses</option>
          <option value="INITIATING">INITIATING</option>
          <option value="RINGING">RINGING</option>
          <option value="CONNECTING">CONNECTING</option>
          <option value="CONNECTED">CONNECTED</option>
          <option value="RECONNECTING">RECONNECTING</option>
          <option value="ENDED">ENDED</option>
          <option value="MISSED">MISSED</option>
          <option value="REJECTED">REJECTED</option>
          <option value="CANCELED">CANCELED</option>
        </Select>
      </FilterBar>

      {error && (
        <div role="alert" className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-300">
          {error}
        </div>
      )}

      <DataTable
        columns={columns}
        data={calls}
        rowKey={(c) => c.id}
        loading={loading}
        emptyTitle="No calls found"
        emptyDescription="No call sessions match the selected filters."
      />
    </AdminShell>
  );
}
