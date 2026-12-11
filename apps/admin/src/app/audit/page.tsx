'use client';

import React, { useEffect, useState } from 'react';
import { AdminShell } from '@/components/layout/AdminShell';
import { StatusBadge } from '@/components/shared/StatusBadge';
import { Badge, DataTable, type DataTableColumn, Tabs } from '@/components/ui';
import { adminFetch } from '@/lib/api';

export default function AuditPage() {
  const [tab, setTab] = useState<'admin' | 'deletion'>('admin');
  const [adminLogs, setAdminLogs] = useState<any[]>([]);
  const [deletionAudits, setDeletionAudits] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      adminFetch<{ logs: any[] }>('/audit-logs?limit=60')
        .then((d) => setAdminLogs(d.logs))
        .catch(() => {}),
      adminFetch<{ audits: any[] }>('/deletion-audits?limit=60')
        .then((d) => setDeletionAudits(d.audits))
        .catch(() => {}),
    ]).finally(() => setLoading(false));
  }, []);

  const adminColumns: DataTableColumn<any>[] = [
    {
      key: 'timestamp',
      header: 'Timestamp',
      render: (l) => <span className="text-muted-foreground">{new Date(l.createdAt).toLocaleString()}</span>,
    },
    {
      key: 'admin',
      header: 'Admin',
      render: (l) => (
        <div className="flex items-center gap-2">
          <span className="text-foreground">{l.adminEmail}</span>
          <StatusBadge status={l.adminRole} size="sm" />
        </div>
      ),
    },
    {
      key: 'action',
      header: 'Action',
      render: (l) => <span className="font-semibold text-foreground">{l.action}</span>,
    },
    {
      key: 'target',
      header: 'Target',
      render: (l) => (
        <span className="font-mono text-foreground">
          {l.targetType} {l.targetId ? `(${l.targetId.slice(0, 8)}...)` : ''}
        </span>
      ),
    },
    {
      key: 'details',
      header: 'Details',
      render: (l) => (
        <span className="font-mono text-muted-foreground">{l.details ? JSON.stringify(l.details) : '—'}</span>
      ),
    },
  ];

  const deletionColumns: DataTableColumn<any>[] = [
    {
      key: 'jobId',
      header: 'Job ID (Anonymous UUID)',
      render: (a) => <span className="font-mono text-foreground">{a.jobId}</span>,
    },
    {
      key: 'status',
      header: 'Status',
      render: (a) => <Badge variant="success">{a.status}</Badge>,
    },
    {
      key: 'completedAt',
      header: 'Completed At',
      render: (a) => (
        <span className="text-muted-foreground">{new Date(a.completedAt || a.createdAt).toLocaleString()}</span>
      ),
    },
    {
      key: 'stats',
      header: 'Purged Counts (Zero PII)',
      render: (a) => <span className="font-mono text-muted-foreground">{JSON.stringify(a.purgedStats)}</span>,
    },
  ];

  return (
    <AdminShell
      title="Audit & Zero-PII Deletion Ledger"
      subtitle="Immutable administrative actions & zero-PII Master Account Deletion proofs"
    >
      <Tabs
        value={tab}
        onChange={(next) => setTab(next as 'admin' | 'deletion')}
        items={[
          { id: 'admin', label: 'Admin Action Trail', count: adminLogs.length },
          { id: 'deletion', label: 'Zero-PII Account Deletion Audits', count: deletionAudits.length },
        ]}
      />

      {tab === 'admin' ? (
        <DataTable
          columns={adminColumns}
          data={adminLogs}
          rowKey={(l) => l.id}
          loading={loading}
          emptyTitle="No admin audit entries"
        />
      ) : (
        <DataTable
          columns={deletionColumns}
          data={deletionAudits}
          rowKey={(a) => a.id}
          loading={loading}
          emptyTitle="No deletion audit records"
        />
      )}
    </AdminShell>
  );
}
