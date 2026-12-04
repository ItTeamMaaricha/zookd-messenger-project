'use client';

import React, { useEffect, useState } from 'react';
import { Lock, Trash2 } from 'lucide-react';
import { AdminShell } from '@/components/AdminShell';
import { useAdminAuth } from '@/context/AdminAuthContext';
import { adminFetch, formatBytes } from '@/lib/api';

export default function MediaPage() {
  const { hasPermission } = useAdminAuth();
  const [items, setItems] = useState<any[]>([]);
  const [totalBytes, setTotalBytes] = useState(0);
  const [search, setSearch] = useState('');

  const load = async () => {
    const q = new URLSearchParams({ search, limit: '50' }).toString();
    const data = await adminFetch<{ items: any[]; totalBytes: number }>(`/media?${q}`);
    setItems(data.items);
    setTotalBytes(data.totalBytes);
  };

  useEffect(() => {
    load();
  }, []);

  const remove = async (id: string, fileName: string) => {
    if (!window.confirm(`Permanently delete media object "${fileName}"?`)) return;
    await adminFetch(`/media/${id}`, { method: 'DELETE' });
    load();
  };

  return (
    <AdminShell title="Media Storage" subtitle={`Total stored across queried objects: ${formatBytes(totalBytes)}`}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          load();
        }}
        className="flex gap-2 max-w-lg"
      >
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search filename or MIME type..."
          className="flex-1 rounded-lg border border-zookd-border bg-zookd-panel px-3 py-2 text-sm focus:border-zookd-accent focus:outline-none"
        />
        <button type="submit" className="rounded-lg bg-zookd-accent px-4 py-2 text-xs font-semibold text-slate-950">
          Search
        </button>
      </form>

      <div className="overflow-x-auto rounded-xl border border-zookd-border bg-zookd-panel">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-zookd-border bg-zookd-card text-xs uppercase text-zookd-muted">
            <tr>
              <th className="px-4 py-3">File</th>
              <th className="px-4 py-3">MIME / Size</th>
              <th className="px-4 py-3">Uploader</th>
              <th className="px-4 py-3">Encryption / Driver</th>
              <th className="px-4 py-3 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zookd-border">
            {items.map((m) => (
              <tr key={m.id} className="hover:bg-zookd-card/50">
                <td className="px-4 py-3 text-xs font-medium">{m.fileName}</td>
                <td className="px-4 py-3 text-xs text-zookd-muted">
                  {m.mimeType} • {formatBytes(m.fileSize)}
                </td>
                <td className="px-4 py-3 text-xs">{m.uploader?.profile?.displayName || m.uploader?.phoneNumber}</td>
                <td className="px-4 py-3 text-xs">
                  <span className="inline-flex items-center gap-1 rounded bg-zookd-card px-2 py-0.5">
                    {m.isEncrypted && <Lock className="h-3 w-3 text-emerald-400" />}
                    {m.isEncrypted ? 'AES-GCM' : 'Plain'} • {m.storageDriver}
                  </span>
                </td>
                <td className="px-4 py-3 text-right">
                  {hasPermission('media:delete') && (
                    <button
                      onClick={() => remove(m.id, m.fileName)}
                      className="rounded-lg border border-rose-500/40 p-1.5 text-rose-300 hover:bg-rose-500/10"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </AdminShell>
  );
}
