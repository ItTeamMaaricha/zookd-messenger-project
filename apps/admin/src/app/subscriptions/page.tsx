'use client';

import React, { useEffect, useState } from 'react';
import {
  Ban,
  Calendar,
  CheckCircle2,
  Clock,
  CreditCard,
  ExternalLink,
  FileText,
  History,
  Upload,
} from 'lucide-react';
import { AdminShell } from '@/components/layout/AdminShell';
import { FilterBar } from '@/components/sections/FilterBar';
import { StatusBadge } from '@/components/shared/StatusBadge';
import {
  Alert,
  Button,
  Card,
  ConfirmDialog,
  DataTable,
  type DataTableColumn,
  Dialog,
  EmptyState,
  Field,
  Input,
  Tabs,
  Textarea,
} from '@/components/ui';
import { useAdminAuth } from '@/context/AdminAuthContext';
import { API_URL, adminFetch, getAdminToken } from '@/lib/api';

const STATUS_TABS = [
  { id: 'ALL', label: 'All Users' },
  { id: 'REQUESTED', label: 'Requested' },
  { id: 'NONE', label: 'New (Unsubscribed)' },
  { id: 'ACTIVE', label: 'Subscribed (Active)' },
  { id: 'EXPIRED', label: 'Expired' },
  { id: 'DISABLED', label: 'Disabled' },
];

export default function SubscriptionsPage() {
  const { hasPermission } = useAdminAuth();
  const [users, setUsers] = useState<any[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [status, setStatus] = useState('ALL');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ text: string; tone: 'success' | 'destructive' } | null>(null);

  // Activate modal state
  const [activateTarget, setActivateTarget] = useState<any>(null);
  const [durationType, setDurationType] = useState<'MONTH' | 'YEAR' | 'CUSTOM'>('MONTH');
  const [customExpiresAt, setCustomExpiresAt] = useState('');
  const [planName, setPlanName] = useState('');
  const [notes, setNotes] = useState('');
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Disable & History modals
  const [disableTarget, setDisableTarget] = useState<any>(null);
  const [historyTarget, setHistoryTarget] = useState<any>(null);
  const [historyItems, setHistoryItems] = useState<any[]>([]);

  const load = async () => {
    setLoading(true);
    try {
      const q = new URLSearchParams({ status, search, limit: '50' }).toString();
      const data = await adminFetch<{ users: any[]; counts: Record<string, number> }>(`/subscriptions?${q}`);
      setUsers(data.users);
      setCounts(data.counts || {});
    } catch (err: any) {
      setFeedback({ text: err.message, tone: 'destructive' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [status]);

  const openActivate = (u: any) => {
    setActivateTarget(u);
    setDurationType('MONTH');
    setCustomExpiresAt('');
    setPlanName(u.subscriptionPlan || '');
    setNotes('');
    setProofFile(null);
  };

  const submitActivate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activateTarget) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      const formData = new FormData();
      formData.append('durationType', durationType);
      if (durationType === 'CUSTOM') formData.append('customExpiresAt', customExpiresAt);
      if (planName.trim()) formData.append('planName', planName.trim());
      if (notes.trim()) formData.append('notes', notes.trim());
      if (proofFile) formData.append('proof', proofFile);

      const token = getAdminToken();
      const res = await fetch(`${API_URL}/api/v1/admin/subscriptions/${activateTarget.id}/activate`, {
        method: 'POST',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body: formData,
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.message || 'Activation failed');

      setFeedback({ text: `Subscription activated for ${activateTarget.phoneNumber}.`, tone: 'success' });
      setActivateTarget(null);
      load();
    } catch (err: any) {
      setFeedback({ text: err.message, tone: 'destructive' });
    } finally {
      setSubmitting(false);
    }
  };

  const confirmDisableSub = async (reason?: string) => {
    if (!disableTarget) return;
    try {
      await adminFetch(`/subscriptions/${disableTarget.id}/disable`, {
        method: 'POST',
        body: JSON.stringify({ reason: reason || 'Subscription disabled by admin' }),
      });
      setFeedback({ text: `Subscription disabled for ${disableTarget.phoneNumber}.`, tone: 'success' });
      setDisableTarget(null);
      load();
    } catch (err: any) {
      setFeedback({ text: err.message, tone: 'destructive' });
    }
  };

  const openHistory = async (u: any) => {
    setHistoryTarget(u);
    try {
      const items = await adminFetch<any[]>(`/subscriptions/${u.id}/history`);
      setHistoryItems(items);
    } catch {
      setHistoryItems([]);
    }
  };

  const totalCount = Object.values(counts).reduce((a, b) => a + b, 0);
  const tabItems = STATUS_TABS.map((t) => ({
    id: t.id,
    label: t.label,
    count: t.id === 'ALL' ? totalCount : counts[t.id] || 0,
  }));

  const columns: DataTableColumn<any>[] = [
    {
      key: 'user',
      header: 'User',
      render: (u) => (
        <div>
          <div className="font-semibold text-foreground">{u.profile?.displayName || 'New User'}</div>
          <div className="font-mono text-muted-foreground">{u.phoneNumber}</div>
          {u.subscriptionRequestedAt && u.subscriptionStatus === 'REQUESTED' && (
            <div className="text-[11px] text-amber-300 mt-0.5 flex items-center gap-1">
              <Clock className="h-3 w-3" /> Requested {new Date(u.subscriptionRequestedAt).toLocaleString()}
            </div>
          )}
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (u) => (
        <div>
          <StatusBadge status={u.subscriptionStatus} />
          {u.subscriptionDisabledReason && u.subscriptionStatus === 'DISABLED' && (
            <div className="text-[11px] text-rose-300 mt-1">{u.subscriptionDisabledReason}</div>
          )}
        </div>
      ),
    },
    {
      key: 'plan',
      header: 'Plan & Expiry',
      render: (u) => (
        <div>
          <div className="font-medium text-foreground">{u.subscriptionPlan || '—'}</div>
          <div className="text-muted-foreground">
            {u.subscriptionExpiresAt
              ? `Expires ${new Date(u.subscriptionExpiresAt).toLocaleDateString()}`
              : 'No active expiry'}
          </div>
        </div>
      ),
    },
    {
      key: 'proof',
      header: 'Payment Proof',
      render: (u) =>
        u.subscriptionProofUrl ? (
          <Button
            href={`${API_URL}${u.subscriptionProofUrl}`}
            external
            variant="secondary"
            size="xs"
            className="text-primary"
          >
            <FileText className="h-3.5 w-3.5" />
            <span className="max-w-[140px] truncate">{u.subscriptionProofName || 'View Proof'}</span>
            <ExternalLink className="h-3 w-3" />
          </Button>
        ) : (
          <span className="text-muted-foreground">None</span>
        ),
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (u) => (
        <div className="inline-flex items-center gap-1.5">
          <Button variant="icon" size="icon" title="Subscription History" onClick={() => openHistory(u)}>
            <History className="h-3.5 w-3.5" />
          </Button>
          {hasPermission('subscriptions:manage') && (
            <Button size="xs" onClick={() => openActivate(u)}>
              <CheckCircle2 className="h-3.5 w-3.5" />
              {u.subscriptionStatus === 'ACTIVE' ? 'Renew / Update' : 'Activate'}
            </Button>
          )}
          {hasPermission('subscriptions:manage') && u.subscriptionStatus === 'ACTIVE' && (
            <Button variant="destructive" size="xs" onClick={() => setDisableTarget(u)}>
              <Ban className="h-3.5 w-3.5" /> Disable
            </Button>
          )}
        </div>
      ),
    },
  ];

  return (
    <AdminShell
      title="Subscriptions & Payment Proofs"
      subtitle="Track new users, pending subscription requests, active plans, expiration & payment verification"
    >
      {feedback && (
        <Alert variant={feedback.tone} onClose={() => setFeedback(null)}>
          {feedback.text}
        </Alert>
      )}

      <Tabs items={tabItems} value={status} onChange={setStatus} />

      <FilterBar
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search phone number, @username, or name..."
        onSubmit={load}
      />

      <DataTable
        columns={columns}
        data={users}
        rowKey={(u) => u.id}
        loading={loading}
        emptyTitle="No matching subscriptions"
        emptyDescription="No users match this subscription filter."
      />

      {/* Activate / Upload Proof Dialog */}
      <Dialog
        open={Boolean(activateTarget)}
        onClose={() => setActivateTarget(null)}
        title={
          <span className="flex items-center gap-2">
            <CreditCard className="h-4 w-4 text-primary" />
            Activate Subscription
          </span>
        }
        description={
          activateTarget ? `${activateTarget.profile?.displayName || 'User'} • ${activateTarget.phoneNumber}` : undefined
        }
        size="md"
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setActivateTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" form="activate-sub-form" size="sm" loading={submitting}>
              {submitting ? 'Activating...' : 'Activate & Unlock Messenger'}
            </Button>
          </>
        }
      >
        <form id="activate-sub-form" onSubmit={submitActivate} className="space-y-4">
          <Field label="Duration">
            <div className="grid grid-cols-3 gap-2">
              {[
                { id: 'MONTH', label: '1 Month' },
                { id: 'YEAR', label: '1 Year' },
                { id: 'CUSTOM', label: 'Custom Date' },
              ].map((opt) => (
                <Button
                  key={opt.id}
                  type="button"
                  size="sm"
                  variant={durationType === opt.id ? 'soft' : 'secondary'}
                  onClick={() => setDurationType(opt.id as any)}
                >
                  {opt.label}
                </Button>
              ))}
            </div>
          </Field>

          {durationType === 'CUSTOM' && (
            <Field label="Custom Expiration Date" required>
              <Input
                type="date"
                required
                value={customExpiresAt}
                onChange={(e) => setCustomExpiresAt(e.target.value)}
                leftIcon={<Calendar className="h-4 w-4" />}
              />
            </Field>
          )}

          <Field label="Plan Label (Optional)">
            <Input
              value={planName}
              onChange={(e) => setPlanName(e.target.value)}
              placeholder="e.g. Monthly Pro, Annual Team"
            />
          </Field>

          <Field label="Payment Proof (Image, PDF, or Receipt Document)">
            <label className="flex items-center justify-center gap-2 rounded-xl border border-dashed border-border bg-surface-2 px-4 py-4 text-xs text-muted-foreground hover:border-primary cursor-pointer transition-colors">
              <Upload className="h-4 w-4 text-primary shrink-0" />
              <span className="truncate">
                {proofFile ? proofFile.name : 'Click to attach payment screenshot or PDF receipt'}
              </span>
              <input
                type="file"
                accept="image/*,.pdf,.doc,.docx"
                className="hidden"
                onChange={(e) => setProofFile(e.target.files?.[0] || null)}
              />
            </label>
          </Field>

          <Field label="Admin Notes (Optional)">
            <Textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Payment reference ID, UPI/Bank ref, or remarks..."
            />
          </Field>
        </form>
      </Dialog>

      {/* History Dialog */}
      <Dialog
        open={Boolean(historyTarget)}
        onClose={() => setHistoryTarget(null)}
        title="Subscription History"
        description={historyTarget?.phoneNumber}
        size="lg"
      >
        <div className="space-y-2.5 text-xs">
          {historyItems.length === 0 ? (
            <EmptyState title="No subscription events recorded yet." className="py-6" />
          ) : (
            historyItems.map((h) => (
              <Card key={h.id} variant="compact" padding="sm" className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-primary">{h.action}</span>
                  <span className="text-muted-foreground">{new Date(h.createdAt).toLocaleString()}</span>
                </div>
                {h.planName && (
                  <div className="text-foreground">
                    Plan: {h.planName} ({h.durationType})
                  </div>
                )}
                {h.expiresAt && (
                  <div className="text-muted-foreground">Expires: {new Date(h.expiresAt).toLocaleString()}</div>
                )}
                {h.actorAdminEmail && <div className="text-muted-foreground">By: {h.actorAdminEmail}</div>}
                {h.notes && <div className="text-muted-foreground">Notes: {h.notes}</div>}
                {h.proofUrl && (
                  <a
                    href={`${API_URL}${h.proofUrl}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-primary hover:underline pt-0.5"
                  >
                    <FileText className="h-3 w-3" /> {h.proofName || 'View Proof'}
                  </a>
                )}
              </Card>
            ))
          )}
        </div>
      </Dialog>

      {/* Disable Subscription Dialog */}
      <ConfirmDialog
        open={Boolean(disableTarget)}
        onClose={() => setDisableTarget(null)}
        onConfirm={confirmDisableSub}
        title="Disable Subscription"
        description={`Disable subscription access for ${disableTarget?.phoneNumber}? Their messenger access will lock immediately.`}
        confirmLabel="Disable Subscription"
        confirmVariant="destructive"
        promptLabel="Reason shown to user"
        defaultPromptValue="Subscription disabled by admin"
      />
    </AdminShell>
  );
}
