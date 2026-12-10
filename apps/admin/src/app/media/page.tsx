'use client';

import React, { useEffect, useState } from 'react';
import { Download, Eye, ExternalLink, FileText, Lock, Trash2, X } from 'lucide-react';
import { AdminShell } from '@/components/AdminShell';
import { useAdminAuth } from '@/context/AdminAuthContext';
import { adminFetch, API_URL, formatBytes } from '@/lib/api';

const resolveAdminMediaUrl = (rawUrl?: string | null) => {
  if (!rawUrl) return '';
  if (/^https?:\/\//i.test(rawUrl)) return rawUrl;
  return `${API_URL}${rawUrl.startsWith('/') ? rawUrl : `/${rawUrl}`}`;
};

export default function MediaPage() {
  const { hasPermission } = useAdminAuth();
  const [items, setItems] = useState<any[]>([]);
  const [totalBytes, setTotalBytes] = useState(0);
  const [search, setSearch] = useState('');
  const [viewerMedia, setViewerMedia] = useState<any | null>(null);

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
                  <div className="inline-flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setViewerMedia(m)}
                      className="rounded-lg border border-zookd-border p-1.5 text-zookd-muted hover:border-zookd-accent hover:text-zookd-accent"
                      title="Open in media viewer"
                    >
                      <Eye className="h-3.5 w-3.5" />
                    </button>
                    {hasPermission('media:delete') && (
                      <button
                        onClick={() => remove(m.id, m.fileName)}
                        className="rounded-lg border border-rose-500/40 p-1.5 text-rose-300 hover:bg-rose-500/10"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {viewerMedia && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          onClick={() => setViewerMedia(null)}
        >
          <div
            className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-zookd-border bg-zookd-panel"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-zookd-border bg-zookd-card px-4 py-3">
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold">{viewerMedia.fileName}</p>
                <p className="text-xs text-zookd-muted">
                  {viewerMedia.mimeType} • {formatBytes(viewerMedia.fileSize)}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {!viewerMedia.isEncrypted && viewerMedia.url && (
                  <a
                    href={resolveAdminMediaUrl(viewerMedia.url)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="rounded-lg border border-zookd-border p-1.5 text-zookd-muted hover:text-white"
                    title="Open in new tab"
                  >
                    <ExternalLink className="h-4 w-4" />
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => setViewerMedia(null)}
                  className="rounded-lg border border-zookd-border p-1.5 text-zookd-muted hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="flex flex-1 items-center justify-center overflow-auto bg-[#080d11] p-6">
              {viewerMedia.isEncrypted ? (
                <div className="max-w-sm space-y-2 text-center">
                  <Lock className="mx-auto h-10 w-10 text-emerald-400" />
                  <p className="text-sm font-medium text-white">End-to-End Encrypted Blob</p>
                  <p className="text-xs text-zookd-muted">
                    This file is AES-256-GCM encrypted client-side. Server administrators cannot inspect encrypted media contents.
                  </p>
                </div>
              ) : viewerMedia.mimeType?.startsWith('image/') ? (
                <img
                  src={resolveAdminMediaUrl(viewerMedia.url)}
                  alt={viewerMedia.fileName}
                  className="max-h-[70vh] max-w-full rounded-lg object-contain"
                />
              ) : viewerMedia.mimeType?.startsWith('video/') ? (
                <video
                  src={resolveAdminMediaUrl(viewerMedia.url)}
                  controls
                  autoPlay
                  className="max-h-[70vh] max-w-full rounded-lg bg-black"
                />
              ) : viewerMedia.mimeType?.startsWith('audio/') ? (
                <audio
                  src={resolveAdminMediaUrl(viewerMedia.url)}
                  controls
                  autoPlay
                  className="w-full max-w-md"
                />
              ) : viewerMedia.mimeType === 'application/pdf' ? (
                <iframe
                  src={resolveAdminMediaUrl(viewerMedia.url)}
                  title={viewerMedia.fileName}
                  className="h-[70vh] w-full rounded-lg bg-white"
                />
              ) : (
                <div className="space-y-3 text-center">
                  <FileText className="mx-auto h-10 w-10 text-zookd-accent" />
                  <p className="text-sm font-medium text-white">{viewerMedia.fileName}</p>
                  <a
                    href={resolveAdminMediaUrl(viewerMedia.url)}
                    download={viewerMedia.fileName}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-zookd-accent px-4 py-2 text-xs font-semibold text-slate-950"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Download File
                  </a>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </AdminShell>
  );
}
