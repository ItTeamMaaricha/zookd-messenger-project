'use client';

import React, { useEffect, useState } from 'react';
import { Download, ExternalLink, Eye, FileText, Lock, Trash2 } from 'lucide-react';
import { AdminShell } from '@/components/layout/AdminShell';
import { FilterBar } from '@/components/sections/FilterBar';
import {
  Badge,
  Button,
  ConfirmDialog,
  DataTable,
  type DataTableColumn,
  Dialog,
} from '@/components/ui';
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
  const [loading, setLoading] = useState(true);
  const [viewerMedia, setViewerMedia] = useState<any | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; fileName: string } | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const q = new URLSearchParams({ search, limit: '50' }).toString();
      const data = await adminFetch<{ items: any[]; totalBytes: number }>(`/media?${q}`);
      setItems(data.items);
      setTotalBytes(data.totalBytes);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const confirmRemove = async () => {
    if (!deleteTarget) return;
    await adminFetch(`/media/${deleteTarget.id}`, { method: 'DELETE' });
    setDeleteTarget(null);
    load();
  };

  const columns: DataTableColumn<any>[] = [
    {
      key: 'fileName',
      header: 'File',
      render: (m) => <span className="font-medium text-foreground">{m.fileName}</span>,
    },
    {
      key: 'mime',
      header: 'MIME / Size',
      render: (m) => (
        <span className="text-muted-foreground">
          {m.mimeType} • {formatBytes(m.fileSize)}
        </span>
      ),
    },
    {
      key: 'uploader',
      header: 'Uploader',
      render: (m) => <span className="text-foreground">{m.uploader?.profile?.displayName || m.uploader?.phoneNumber}</span>,
    },
    {
      key: 'driver',
      header: 'Encryption / Driver',
      render: (m) => (
        <Badge variant={m.isEncrypted ? 'success' : 'secondary'} size="sm">
          {m.isEncrypted && <Lock className="h-3 w-3" />}
          {m.isEncrypted ? 'AES-GCM' : 'Plain'} • {m.storageDriver}
        </Badge>
      ),
    },
    {
      key: 'action',
      header: 'Action',
      align: 'right',
      render: (m) => (
        <div className="inline-flex items-center gap-1.5">
          <Button variant="icon" size="icon" onClick={() => setViewerMedia(m)} title="Open in media viewer">
            <Eye className="h-3.5 w-3.5" />
          </Button>
          {hasPermission('media:delete') && (
            <Button
              variant="destructive"
              size="icon"
              onClick={() => setDeleteTarget({ id: m.id, fileName: m.fileName })}
              title="Delete media object"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          )}
        </div>
      ),
    },
  ];

  return (
    <AdminShell
      title="Media Storage"
      subtitle={`Total stored across queried objects: ${formatBytes(totalBytes)}`}
    >
      <FilterBar
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search filename or MIME type..."
        onSubmit={load}
      />

      <DataTable
        columns={columns}
        data={items}
        rowKey={(m) => m.id}
        loading={loading}
        emptyTitle="No media objects found"
        emptyDescription="Uploaded encrypted attachments and plain media will appear here."
      />

      <Dialog
        open={Boolean(viewerMedia)}
        onClose={() => setViewerMedia(null)}
        title={viewerMedia?.fileName || 'Media Preview'}
        description={
          viewerMedia ? `${viewerMedia.mimeType} • ${formatBytes(viewerMedia.fileSize)}` : undefined
        }
        size="xl"
        footer={
          viewerMedia && !viewerMedia.isEncrypted && viewerMedia.url ? (
            <Button href={resolveAdminMediaUrl(viewerMedia.url)} external variant="secondary" size="sm">
              <ExternalLink className="h-3.5 w-3.5" />
              Open in New Tab
            </Button>
          ) : undefined
        }
      >
        {viewerMedia && (
          <div className="flex items-center justify-center rounded-xl bg-canvas p-6 min-h-[260px]">
            {viewerMedia.isEncrypted ? (
              <div className="max-w-sm space-y-2 text-center">
                <Lock className="mx-auto h-10 w-10 text-emerald-400" />
                <p className="text-sm font-medium text-foreground">End-to-End Encrypted Blob</p>
                <p className="text-xs text-muted-foreground">
                  This file is AES-256-GCM encrypted client-side. Server administrators cannot inspect encrypted media contents.
                </p>
              </div>
            ) : viewerMedia.mimeType?.startsWith('image/') ? (
              <img
                src={resolveAdminMediaUrl(viewerMedia.url)}
                alt={viewerMedia.fileName}
                className="max-h-[65vh] max-w-full rounded-lg object-contain"
              />
            ) : viewerMedia.mimeType?.startsWith('video/') ? (
              <video
                src={resolveAdminMediaUrl(viewerMedia.url)}
                controls
                autoPlay
                className="max-h-[65vh] max-w-full rounded-lg bg-black"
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
                className="h-[65vh] w-full rounded-lg bg-white"
              />
            ) : (
              <div className="space-y-3 text-center">
                <FileText className="mx-auto h-10 w-10 text-primary" />
                <p className="text-sm font-medium text-foreground">{viewerMedia.fileName}</p>
                <Button href={resolveAdminMediaUrl(viewerMedia.url)} download={viewerMedia.fileName} size="sm">
                  <Download className="h-3.5 w-3.5" />
                  Download File
                </Button>
              </div>
            )}
          </div>
        )}
      </Dialog>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={confirmRemove}
        title="Delete Media Object"
        description={`Permanently delete media object "${deleteTarget?.fileName}" from storage?`}
        confirmLabel="Delete Media"
      />
    </AdminShell>
  );
}
