'use client';

import React, { useEffect, useState } from 'react';
import { AdminShell } from '@/components/AdminShell';
import { adminFetch } from '@/lib/api';

export default function AuditPage() {
  const [tab, setTab] = useState<'admin' | 'deletion'>('admin');
  const [adminLogs, setAdminLogs] = useState<any[]>([]);
  const [deletionAudits, setDeletionAudits] = useState<any[]>([]);

  useEffect(() => {
    adminFetch<{ logs: any[] }>('/audit-logs?limit=60').then((d) => setAdminLogs(d.logs)).catch(() => {});
    adminFetch<{ audits: any[] }>('/deletion-audits?limit=60').then((d) => setDeletionAudits(d.audits)).catch(() => {});
  }, []);

  return (
    <AdminShell title="Audit & Zero-PII Deletion Ledger" subtitle="Immutable administrative actions & zero-PII Master Account Deletion proofs">
      <div className="flex gap-2">
        <button
          onClick={() => setTab('admin')}
          className={`rounded-lg px-4 py-2 text-xs font-semibold ${
            tab === 'admin' ? 'bg-zookd-accent text-slate-950' : 'border border-zookd-border bg-zookd-panel text-zookd-muted'
          }`}
        >
          Admin Action Trail ({adminLogs.length})
        </button>
        <button
          onClick={() => setTab('deletion')}
          className={`rounded-lg px-4 py-2 text-xs font-semibold ${
            tab === 'deletion' ? 'bg-zookd-accent text-slate-950' : 'border border-zookd-border bg-zookd-panel text-zookd-muted'
          }`}
        >
          Zero-PII Account Deletion Audits ({deletionAudits.length})
        </button>
      </div>

      {tab === 'admin' ? (
        <div className="overflow-x-auto rounded-xl border border-zookd-border bg-zookd-panel">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-zookd-border bg-zookd-card text-xs uppercase text-zookd-muted">
              <tr>
                <th className="px-4 py-3">Timestamp</th>
                <th className="px-4 py-3">Admin</th>
                <th className="px-4 py-3">Action</th>
                <th className="px-4 py-3">Target</th>
                <th className="px-4 py-3">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zookd-border text-xs">
              {adminLogs.map((l) => (
                <tr key={l.id}>
                  <td className="px-4 py-3 text-zookd-muted">{new Date(l.createdAt).toLocaleString()}</td>
                  <td className="px-4 py-3">
                    {l.adminEmail} <span className="text-zookd-accent">({l.adminRole})</span>
                  </td>
                  <td className="px-4 py-3 font-semibold">{l.action}</td>
                  <td className="px-4 py-3 font-mono">{l.targetType} {l.targetId ? `(${l.targetId.slice(0, 8)}...)` : ''}</td>
                  <td className="px-4 py-3 font-mono text-zookd-muted">{l.details ? JSON.stringify(l.details) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-zookd-border bg-zookd-panel">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-zookd-border bg-zookd-card text-xs uppercase text-zookd-muted">
              <tr>
                <th className="px-4 py-3">Job ID (Anonymous UUID)</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Completed At</th>
                <th className="px-4 py-3">Purged Counts (Zero PII)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zookd-border text-xs">
              {deletionAudits.map((a) => (
                <tr key={a.id}>
                  <td className="px-4 py-3 font-mono">{a.jobId}</td>
                  <td className="px-4 py-3 text-emerald-400 font-semibold">{a.status}</td>
                  <td className="px-4 py-3 text-zookd-muted">{new Date(a.completedAt || a.createdAt).toLocaleString()}</td>
                  <td className="px-4 py-3 font-mono text-zookd-muted">{JSON.stringify(a.purgedStats)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </AdminShell>
  );
}
