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
  Search,
  Upload,
  X,
} from 'lucide-react';
import { AdminShell } from '@/components/AdminShell';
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

const STATUS_BADGE: Record<string, string> = {
  NONE: 'bg-slate-700/70 text-slate-300',
  REQUESTED: 'bg-amber-500/20 text-amber-300 border border-amber-500/40',
  ACTIVE: 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40',
  EXPIRED: 'bg-orange-500/20 text-orange-300',
  DISABLED: 'bg-rose-500/20 text-rose-300 border border-rose-500/40',
};

export default function SubscriptionsPage() {
  const { hasPermission } = useAdminAuth();
  const [users, setUsers] = useState<any[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [status, setStatus] = useState('ALL');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState('');

  // Activate modal state
  const [activateTarget, setActivateTarget] = useState<any>(null);
  const [durationType, setDurationType] = useState<'MONTH' | 'YEAR' | 'CUSTOM'>('MONTH');
  const [customExpiresAt, setCustomExpiresAt] = useState('');
  const [planName, setPlanName] = useState('');
  const [notes, setNotes] = useState('');
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // History modal state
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
      setFeedback(err.message);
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
    setFeedback('');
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

      setFeedback(`Subscription activated for ${activateTarget.phoneNumber}.`);
      setActivateTarget(null);
      load();
    } catch (err: any) {
      setFeedback(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const disableSub = async (u: any) => {
    const reason = window.prompt(`Disable subscription for ${u.phoneNumber}? Enter reason:`, 'Subscription disabled by admin');
    if (reason === null) return;
    try {
      await adminFetch(`/subscriptions/${u.id}/disable`, {
        method: 'POST',
        body: JSON.stringify({ reason }),
      });
      setFeedback(`Subscription disabled for ${u.phoneNumber}.`);
      load();
    } catch (err: any) {
      setFeedback(err.message);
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

  return (
    <AdminShell
      title="Subscriptions & Payment Proofs"
      subtitle="Track new users, pending subscription requests, active plans, expiration & payment verification"
    >
      {feedback && (
        <div className="flex items-center justify-between rounded-xl border border-zookd-accent/40 bg-zookd-accent/10 px-4 py-2.5 text-xs text-emerald-200">
          <span>{feedback}</span>
          <button onClick={() => setFeedback('')}>
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Status Filter Tabs */}
      <div className="flex flex-wrap gap-2">
        {STATUS_TABS.map((t) => {
          const count =
            t.id === 'ALL'
              ? Object.values(counts).reduce((a, b) => a + b, 0)
              : counts[t.id] || 0;
          const active = status === t.id;
          return (
            <button
              key={t.id}
              onClick={() => setStatus(t.id)}
              className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
                active
                  ? 'bg-zookd-accent text-slate-950'
                  : 'border border-zookd-border bg-zookd-panel text-zookd-muted hover:text-zookd-text'
              }`}
            >
              <span>{t.label}</span>
              <span
                className={`rounded-full px-1.5 py-0.5 text-[10px] ${
                  active ? 'bg-black/20 text-slate-950' : 'bg-zookd-card text-zookd-text'
                }`}
              >
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Search */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          load();
        }}
        className="flex gap-2 max-w-lg"
      >
        <div className="relative flex-1">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-zookd-muted" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search phone number, @username, or name..."
            className="w-full rounded-lg border border-zookd-border bg-zookd-panel pl-9 pr-3 py-2 text-sm focus:border-zookd-accent focus:outline-none"
          />
        </div>
        <button type="submit" className="rounded-lg bg-zookd-accent px-4 py-2 text-xs font-semibold text-slate-950">
          Search
        </button>
      </form>

      {/* Table */}
      <div className="overflow-x-auto rounded-xl border border-zookd-border bg-zookd-panel">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-zookd-border bg-zookd-card text-xs uppercase text-zookd-muted">
            <tr>
              <th className="px-4 py-3">User</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Plan & Expiry</th>
              <th className="px-4 py-3">Payment Proof</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zookd-border text-xs">
            {loading ? (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-zookd-muted">
                  Loading subscriptions...
                </td>
              </tr>
            ) : users.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-zookd-muted">
                  No users match this subscription filter.
                </td>
              </tr>
            ) : (
              users.map((u) => (
                <tr key={u.id} className="hover:bg-zookd-card/50">
                  <td className="px-4 py-3">
                    <div className="font-semibold text-zookd-text">{u.profile?.displayName || 'New User'}</div>
                    <div className="font-mono text-zookd-muted">{u.phoneNumber}</div>
                    {u.subscriptionRequestedAt && u.subscriptionStatus === 'REQUESTED' && (
                      <div className="text-[11px] text-amber-300 mt-0.5 flex items-center gap-1">
                        <Clock className="h-3 w-3" /> Requested {new Date(u.subscriptionRequestedAt).toLocaleString()}
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <span className={`inline-block rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${STATUS_BADGE[u.subscriptionStatus] || ''}`}>
                      {u.subscriptionStatus}
                    </span>
                    {u.subscriptionDisabledReason && u.subscriptionStatus === 'DISABLED' && (
                      <div className="text-[11px] text-rose-300 mt-1">{u.subscriptionDisabledReason}</div>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <div className="font-medium text-zookd-text">{u.subscriptionPlan || '—'}</div>
                    <div className="text-zookd-muted">
                      {u.subscriptionExpiresAt
                        ? `Expires ${new Date(u.subscriptionExpiresAt).toLocaleDateString()}`
                        : 'No active expiry'}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    {u.subscriptionProofUrl ? (
                      <a
                        href={`${API_URL}${u.subscriptionProofUrl}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-lg border border-zookd-border bg-zookd-card px-2.5 py-1 text-zookd-accent hover:underline"
                      >
                        <FileText className="h-3.5 w-3.5" />
                        <span className="max-w-[140px] truncate">{u.subscriptionProofName || 'View Proof'}</span>
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    ) : (
                      <span className="text-zookd-muted">None</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        onClick={() => openHistory(u)}
                        title="Subscription History"
                        className="rounded-lg border border-zookd-border p-1.5 text-zookd-muted hover:text-zookd-text"
                      >
                        <History className="h-3.5 w-3.5" />
                      </button>
                      {hasPermission('subscriptions:manage') && (
                        <button
                          onClick={() => openActivate(u)}
                          className="inline-flex items-center gap-1 rounded-lg bg-zookd-accent px-2.5 py-1.5 text-[11px] font-semibold text-slate-950 hover:bg-zookd-accentHover"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          {u.subscriptionStatus === 'ACTIVE' ? 'Renew / Update' : 'Activate'}
                        </button>
                      )}
                      {hasPermission('subscriptions:manage') && u.subscriptionStatus === 'ACTIVE' && (
                        <button
                          onClick={() => disableSub(u)}
                          className="inline-flex items-center gap-1 rounded-lg border border-rose-500/40 px-2.5 py-1.5 text-[11px] font-semibold text-rose-300 hover:bg-rose-500/10"
                        >
                          <Ban className="h-3.5 w-3.5" /> Disable
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Activate / Upload Proof Modal */}
      {activateTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <form
            onSubmit={submitActivate}
            className="w-full max-w-lg rounded-2xl border border-zookd-border bg-zookd-panel p-6 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-zookd-border pb-3">
              <div>
                <h2 className="text-base font-semibold flex items-center gap-2">
                  <CreditCard className="h-4 w-4 text-zookd-accent" />
                  Activate Subscription
                </h2>
                <p className="text-xs text-zookd-muted">
                  {activateTarget.profile?.displayName || 'User'} • {activateTarget.phoneNumber}
                </p>
              </div>
              <button type="button" onClick={() => setActivateTarget(null)} className="text-zookd-muted hover:text-white">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-medium text-zookd-muted">Duration</label>
              <div className="grid grid-cols-3 gap-2">
                {[
                  { id: 'MONTH', label: '1 Month' },
                  { id: 'YEAR', label: '1 Year' },
                  { id: 'CUSTOM', label: 'Custom Date' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setDurationType(opt.id as any)}
                    className={`rounded-lg border py-2 text-xs font-semibold ${
                      durationType === opt.id
                        ? 'border-zookd-accent bg-zookd-accent/15 text-zookd-accent'
                        : 'border-zookd-border bg-zookd-card text-zookd-muted'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {durationType === 'CUSTOM' && (
              <div>
                <label className="block text-xs font-medium text-zookd-muted mb-1">Custom Expiration Date</label>
                <div className="relative">
                  <Calendar className="absolute left-3 top-2.5 h-4 w-4 text-zookd-muted" />
                  <input
                    type="date"
                    required
                    value={customExpiresAt}
                    onChange={(e) => setCustomExpiresAt(e.target.value)}
                    className="w-full rounded-lg border border-zookd-border bg-zookd-card pl-9 pr-3 py-2 text-sm text-zookd-text"
                  />
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-zookd-muted mb-1">Plan Label (Optional)</label>
              <input
                value={planName}
                onChange={(e) => setPlanName(e.target.value)}
                placeholder="e.g. Monthly Pro, Annual Team"
                className="w-full rounded-lg border border-zookd-border bg-zookd-card px-3 py-2 text-sm text-zookd-text"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zookd-muted mb-1">
                Payment Proof (Image, PDF, or Receipt Document)
              </label>
              <label className="flex items-center justify-center gap-2 rounded-xl border border-dashed border-zookd-border bg-zookd-card px-4 py-4 text-xs text-zookd-muted hover:border-zookd-accent cursor-pointer">
                <Upload className="h-4 w-4 text-zookd-accent" />
                <span>{proofFile ? proofFile.name : 'Click to attach payment screenshot or PDF receipt'}</span>
                <input
                  type="file"
                  accept="image/*,.pdf,.doc,.docx"
                  className="hidden"
                  onChange={(e) => setProofFile(e.target.files?.[0] || null)}
                />
              </label>
            </div>

            <div>
              <label className="block text-xs font-medium text-zookd-muted mb-1">Admin Notes (Optional)</label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Payment reference ID, UPI/Bank ref, or remarks..."
                className="w-full rounded-lg border border-zookd-border bg-zookd-card px-3 py-2 text-sm text-zookd-text"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setActivateTarget(null)}
                className="rounded-lg border border-zookd-border px-4 py-2 text-xs text-zookd-muted"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="rounded-lg bg-zookd-accent px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-zookd-accentHover disabled:opacity-50"
              >
                {submitting ? 'Activating...' : 'Activate & Unlock Messenger'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* History Modal */}
      {historyTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-xl max-h-[80vh] overflow-y-auto rounded-2xl border border-zookd-border bg-zookd-panel p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-zookd-border pb-3">
              <div>
                <h2 className="text-base font-semibold">Subscription History</h2>
                <p className="text-xs text-zookd-muted">{historyTarget.phoneNumber}</p>
              </div>
              <button onClick={() => setHistoryTarget(null)} className="text-zookd-muted hover:text-white">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="space-y-2 text-xs">
              {historyItems.length === 0 ? (
                <div className="py-6 text-center text-zookd-muted">No subscription events recorded yet.</div>
              ) : (
                historyItems.map((h) => (
                  <div key={h.id} className="rounded-lg bg-zookd-card p-3 space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-zookd-accent">{h.action}</span>
                      <span className="text-zookd-muted">{new Date(h.createdAt).toLocaleString()}</span>
                    </div>
                    {h.planName && <div>Plan: {h.planName} ({h.durationType})</div>}
                    {h.expiresAt && <div>Expires: {new Date(h.expiresAt).toLocaleString()}</div>}
                    {h.actorAdminEmail && <div className="text-zookd-muted">By: {h.actorAdminEmail}</div>}
                    {h.notes && <div className="text-zookd-muted">Notes: {h.notes}</div>}
                    {h.proofUrl && (
                      <a
                        href={`${API_URL}${h.proofUrl}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-zookd-accent hover:underline"
                      >
                        <FileText className="h-3 w-3" /> {h.proofName || 'View Proof'}
                      </a>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </AdminShell>
  );
}
