'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  DownloadCloud,
  ExternalLink,
  Rocket,
  ShieldCheck,
  Sparkles,
  Trash2,
  UploadCloud,
  Wrench,
} from 'lucide-react';
import { AdminShell } from '@/components/layout/AdminShell';

export interface AppReleaseItem {
  id: string;
  platform: 'ANDROID' | 'IOS';
  storageKey?: string | null;
  versionName: string;
  versionCode: number;
  fileName: string;
  fileSize: number;
  fileSizeLabel: string;
  sha256: string | null;
  releaseTitle: string | null;
  features: string[];
  fixes: string[];
  releaseNotes: string | null;
  isMandatory: boolean;
  isPublished?: boolean;
  publishedAt?: string | null;
  updatedAt?: string | null;
  downloadUrl: string | null;
}
import {
  Alert,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  Textarea,
} from '@/components/ui';
import { useAdminAuth } from '@/context/AdminAuthContext';
import { API_URL, adminFetch, formatBytes } from '@/lib/api';

async function computeFileSha256Browser(file: File): Promise<string> {
  const buf = await file.arrayBuffer();
  const hashBuf = await crypto.subtle.digest('SHA-256', buf);
  return Array.from(new Uint8Array(hashBuf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function uploadWithProgress(
  url: string,
  file: File,
  onProgress: (pct: number) => void
): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', url, true);
    xhr.setRequestHeader('Content-Type', 'application/vnd.android.package-archive');
    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable && ev.total > 0) {
        onProgress(Math.min(100, Math.round((ev.loaded / ev.total) * 100)));
      }
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        onProgress(100);
        resolve();
      } else {
        reject(new Error(`Object storage upload failed (HTTP ${xhr.status})`));
      }
    };
    xhr.onerror = () => reject(new Error('Network error while uploading APK to Neon Storage'));
    xhr.send(file);
  });
}

export default function AppReleasesPage() {
  const { hasPermission } = useAdminAuth();
  const canManage = hasPermission('releases:manage');

  const [releases, setReleases] = useState<AppReleaseItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [uploadPct, setUploadPct] = useState<number | null>(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // Form state
  const [versionName, setVersionName] = useState('1.1.0');
  const [versionCode, setVersionCode] = useState('2');
  const [releaseTitle, setReleaseTitle] = useState('Zookd Messenger Update');
  const [featuresText, setFeaturesText] = useState(
    'F-Droid style automatic Android self-updater\nReal-time update notifications & in-app changelog'
  );
  const [fixesText, setFixesText] = useState(
    'Improved voice calling connectivity & WebRTC reliability\nUnlimited API rate limits and faster Neon asset delivery'
  );
  const [releaseNotes, setReleaseNotes] = useState('');
  const [storageKeyInput, setStorageKeyInput] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isMandatory, setIsMandatory] = useState(false);
  const [notifyUsers, setNotifyUsers] = useState(true);

  const loadReleases = useCallback(async () => {
    setLoading(true);
    try {
      const data = await adminFetch<AppReleaseItem[]>('/releases');
      setReleases(Array.isArray(data) ? data : []);
      if (Array.isArray(data) && data.length > 0) {
        const nextCode = Math.max(...data.map((r) => r.versionCode)) + 1;
        setVersionCode(String(nextCode));
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to load releases');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadReleases();
  }, [loadReleases]);

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage) return;

    setErrorMsg('');
    setSuccessMsg('');
    const parsedCode = Number(versionCode);
    if (!versionName.trim() || !Number.isFinite(parsedCode) || parsedCode < 1) {
      setErrorMsg('Provide a valid version name (e.g. 1.2.0) and positive integer build code.');
      return;
    }

    if (!selectedFile && !storageKeyInput.trim()) {
      setErrorMsg('Select an .apk file to upload or enter an existing Neon Storage key.');
      return;
    }

    setSubmitting(true);
    try {
      let finalStorageKey = storageKeyInput.trim();
      let fileSize = 0;
      let sha256: string | undefined;
      let fileName = selectedFile?.name || `zookd-messenger-v${versionName.trim()}-b${parsedCode}.apk`;

      if (selectedFile) {
        setUploadPct(1);
        sha256 = await computeFileSha256Browser(selectedFile);
        fileSize = selectedFile.size;

        const presigned = await adminFetch<{
          uploadUrl: string | null;
          storageKey: string;
          driver: string;
        }>('/releases/presign', {
          method: 'POST',
          body: JSON.stringify({
            versionName: versionName.trim(),
            versionCode: parsedCode,
            fileName,
          }),
        });

        finalStorageKey = presigned.storageKey;

        if (presigned.uploadUrl) {
          await uploadWithProgress(presigned.uploadUrl, selectedFile, setUploadPct);
        } else {
          // Local storage driver fallback via multipart FormData
          const form = new FormData();
          form.append('apk', selectedFile);
          form.append('versionName', versionName.trim());
          form.append('versionCode', String(parsedCode));
          form.append('releaseTitle', releaseTitle.trim());
          form.append('features', featuresText);
          form.append('fixes', fixesText);
          form.append('releaseNotes', releaseNotes.trim());
          form.append('isMandatory', String(isMandatory));
          form.append('notifyUsers', String(notifyUsers));
          form.append('sha256', sha256);

          const res = await adminFetch<{ release: AppReleaseItem; notifiedUsersCount: number }>(
            '/releases',
            { method: 'POST', body: form }
          );
          setSuccessMsg(
            `Published v${res.release.versionName} (Build ${res.release.versionCode}) and queued notifications for ${res.notifiedUsersCount} users.`
          );
          setSelectedFile(null);
          setUploadPct(null);
          await loadReleases();
          return;
        }
      }

      const published = await adminFetch<{ release: AppReleaseItem; notifiedUsersCount: number }>(
        '/releases',
        {
          method: 'POST',
          body: JSON.stringify({
            versionName: versionName.trim(),
            versionCode: parsedCode,
            releaseTitle: releaseTitle.trim(),
            features: featuresText,
            fixes: fixesText,
            releaseNotes: releaseNotes.trim(),
            isMandatory,
            notifyUsers,
            storageKey: finalStorageKey,
            fileName,
            fileSize,
            sha256,
          }),
        }
      );

      setSuccessMsg(
        `Published v${published.release.versionName} (Build ${published.release.versionCode}) to Neon & notified ${published.notifiedUsersCount} users.`
      );
      setSelectedFile(null);
      setStorageKeyInput('');
      setUploadPct(null);
      await loadReleases();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to publish release');
    } finally {
      setSubmitting(false);
      setUploadPct(null);
    }
  };

  const handleDelete = async (rel: AppReleaseItem) => {
    if (!canManage) return;
    if (!window.confirm(`Delete Android release v${rel.versionName} (Build ${rel.versionCode})?`)) {
      return;
    }
    try {
      await adminFetch(`/releases/${rel.id}`, { method: 'DELETE' });
      setSuccessMsg(`Deleted release v${rel.versionName} (Build ${rel.versionCode}).`);
      await loadReleases();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to delete release');
    }
  };

  return (
    <AdminShell
      title="Android App Releases (F-Droid OTA)"
      subtitle="Publish APK updates to Neon Database + Neon Object Storage and notify every Android device in real time"
    >
      {errorMsg && (
        <Alert variant="destructive" onClose={() => setErrorMsg('')}>
          {errorMsg}
        </Alert>
      )}
      {successMsg && (
        <Alert variant="success" onClose={() => setSuccessMsg('')}>
          {successMsg}
        </Alert>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-5 gap-5">
        {/* Left column: Publish New Release Form */}
        <Card className="xl:col-span-2">
          <CardHeader>
            <CardTitle>
              <Rocket className="h-4 w-4 text-primary" /> Publish New Android Release
            </CardTitle>
            <CardDescription>
              Direct-to-Neon Object Storage APK upload with SHA-256 integrity verification and automatic
              push + Socket.IO notifications.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handlePublish} className="space-y-3.5">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-muted-foreground mb-1">
                    Version Name
                  </label>
                  <Input
                    value={versionName}
                    onChange={(e) => setVersionName(e.target.value)}
                    placeholder="1.2.0"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-muted-foreground mb-1">
                    Build Code (Integer)
                  </label>
                  <Input
                    type="number"
                    min={1}
                    value={versionCode}
                    onChange={(e) => setVersionCode(e.target.value)}
                    placeholder="2"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-muted-foreground mb-1">
                  Release Title
                </label>
                <Input
                  value={releaseTitle}
                  onChange={(e) => setReleaseTitle(e.target.value)}
                  placeholder="Zookd Messenger v1.2.0"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-muted-foreground mb-1">
                  Signed APK File (.apk)
                </label>
                <label className="flex flex-col items-center justify-center border border-dashed border-border rounded-lg p-4 cursor-pointer hover:border-primary/60 transition-colors bg-muted/20">
                  <UploadCloud className="h-6 w-6 text-primary mb-1.5" />
                  <span className="text-xs font-medium text-foreground">
                    {selectedFile
                      ? `${selectedFile.name} (${formatBytes(selectedFile.size)})`
                      : 'Choose .apk binary to upload to Neon Storage'}
                  </span>
                  <input
                    type="file"
                    accept=".apk,application/vnd.android.package-archive"
                    className="hidden"
                    onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
                  />
                </label>
              </div>

              <div>
                <label className="block text-xs font-medium text-muted-foreground mb-1">
                  Or Reuse Neon Storage Key (Optional)
                </label>
                <Input
                  value={storageKeyInput}
                  onChange={(e) => setStorageKeyInput(e.target.value)}
                  placeholder="releases/zookd-messenger-latest.apk"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-muted-foreground mb-1">
                  New Features (one per line)
                </label>
                <Textarea
                  rows={3}
                  value={featuresText}
                  onChange={(e) => setFeaturesText(e.target.value)}
                  placeholder="F-Droid style automatic OTA updater..."
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-muted-foreground mb-1">
                  Bug Fixes & Improvements (one per line)
                </label>
                <Textarea
                  rows={3}
                  value={fixesText}
                  onChange={(e) => setFixesText(e.target.value)}
                  placeholder="Fixed calling audio setup..."
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-muted-foreground mb-1">
                  Additional Release Notes (Optional)
                </label>
                <Textarea
                  rows={2}
                  value={releaseNotes}
                  onChange={(e) => setReleaseNotes(e.target.value)}
                  placeholder="Summary notes shown in mobile App Updates screen..."
                />
              </div>

              <div className="flex flex-col gap-2 pt-1">
                <label className="flex items-center gap-2 text-xs text-foreground cursor-pointer">
                  <input
                    type="checkbox"
                    checked={notifyUsers}
                    onChange={(e) => setNotifyUsers(e.target.checked)}
                    className="rounded border-border"
                  />
                  Send instant in-app + push notifications to users
                </label>
                <label className="flex items-center gap-2 text-xs text-foreground cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isMandatory}
                    onChange={(e) => setIsMandatory(e.target.checked)}
                    className="rounded border-border"
                  />
                  Mark update as Mandatory / Required
                </label>
              </div>

              {uploadPct !== null && (
                <div className="space-y-1">
                  <div className="flex justify-between text-xs text-muted-foreground">
                    <span>Uploading APK to Neon Object Storage...</span>
                    <span>{uploadPct}%</span>
                  </div>
                  <div className="h-2 rounded-full bg-muted overflow-hidden">
                    <div
                      className="h-full bg-primary transition-all duration-150"
                      style={{ width: `${uploadPct}%` }}
                    />
                  </div>
                </div>
              )}

              <Button type="submit" disabled={!canManage || submitting} className="w-full">
                <Rocket className="h-4 w-4 mr-1.5" />
                {submitting ? 'Publishing Release...' : 'Publish Release to Neon'}
              </Button>
            </form>
          </CardContent>
        </Card>

        {/* Right column: Published Releases History */}
        <Card className="xl:col-span-3">
          <CardHeader>
            <CardTitle>
              <DownloadCloud className="h-4 w-4 text-primary" /> Published Android Builds (
              {releases.length})
            </CardTitle>
            <CardDescription>
              Android devices automatically compare their installed versionCode against the highest
              published build in Neon Database.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {loading ? (
              <p className="text-sm text-muted-foreground py-6 text-center">Loading releases...</p>
            ) : releases.length === 0 ? (
              <p className="text-sm text-muted-foreground py-6 text-center">
                No releases published in Neon Postgres yet. Publish your first build or run{' '}
                <code>pnpm apk:upload</code>.
              </p>
            ) : (
              releases.map((rel, idx) => (
                <div
                  key={rel.id}
                  className="rounded-xl border border-border bg-card/50 p-4 space-y-2.5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-semibold text-sm text-foreground">
                          v{rel.versionName} (Build {rel.versionCode})
                        </span>
                        {idx === 0 && <Badge variant="success">Latest</Badge>}
                        {rel.isMandatory && <Badge variant="destructive">Required</Badge>}
                        <Badge variant="default">{rel.fileSizeLabel}</Badge>
                      </div>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        {rel.releaseTitle || rel.fileName} • Published{' '}
                        {new Date(rel.publishedAt || rel.updatedAt || Date.now()).toLocaleString()}
                      </p>
                    </div>

                    <div className="flex items-center gap-2">
                      <a
                        href={`${API_URL}/api/v1/releases/apk/download?releaseId=${encodeURIComponent(
                          rel.id
                        )}`}
                        target="_blank"
                        rel="noreferrer"
                      >
                        <Button variant="outline" size="sm">
                          <ExternalLink className="h-3.5 w-3.5 mr-1" /> APK
                        </Button>
                      </a>
                      {canManage && (
                        <Button variant="destructive" size="sm" onClick={() => void handleDelete(rel)}>
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      )}
                    </div>
                  </div>

                  {rel.releaseNotes && (
                    <p className="text-xs text-muted-foreground">{rel.releaseNotes}</p>
                  )}

                  {rel.features.length > 0 && (
                    <div className="space-y-1">
                      <p className="text-[11px] font-semibold text-emerald-400 flex items-center gap-1">
                        <Sparkles className="h-3 w-3" /> FEATURES
                      </p>
                      <ul className="space-y-0.5 pl-4 list-disc text-xs text-foreground">
                        {rel.features.map((f, i) => (
                          <li key={i}>{f}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {rel.fixes.length > 0 && (
                    <div className="space-y-1">
                      <p className="text-[11px] font-semibold text-amber-400 flex items-center gap-1">
                        <Wrench className="h-3 w-3" /> FIXES
                      </p>
                      <ul className="space-y-0.5 pl-4 list-disc text-xs text-foreground">
                        {rel.fixes.map((f, i) => (
                          <li key={i}>{f}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {rel.sha256 && (
                    <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground font-mono bg-muted/40 px-2.5 py-1.5 rounded-md break-all">
                      <ShieldCheck className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                      <span>{rel.sha256}</span>
                    </div>
                  )}
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>
    </AdminShell>
  );
}
