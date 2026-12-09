'use client';

import React, { useEffect, useState } from 'react';
import { Ban, CheckCircle2, Eye, KeyRound, Search, Trash2, UserX, X } from 'lucide-react';
import { AdminShell } from '@/components/AdminShell';
import { useAdminAuth } from '@/context/AdminAuthContext';
import { adminFetch } from '@/lib/api';

export default function UsersPage() {
  const { hasPermission } = useAdminAuth();
  const [users, setUsers] = useState<any[]>([]);
  const [total, setTotal] = useState(0);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('ALL');
  const [loading, setLoading] = useState(true);
  const [selectedUser, setSelectedUser] = useState<any>(null);
  const [feedback, setFeedback] = useState('');

  const load = async () => {
    setLoading(true);
    try {
      const q = new URLSearchParams({ search, status, limit: '50' }).toString();
      const data = await adminFetch<{ users: any[]; total: number }>(`/users?${q}`);
      setUsers(data.users);
      setTotal(data.total);
    } catch (err: any) {
      setFeedback(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [status]);

  const openDetails = async (id: string) => {
    try {
      const detail = await adminFetch(`/users/${id}`);
      setSelectedUser(detail);
    } catch (err: any) {
      setFeedback(err.message);
    }
  };

  const toggleSuspend = async (u: any) => {
    const nextState = !u.isSuspended;
    const reason = nextState ? window.prompt('Suspension reason:', 'Policy violation') || 'Suspended by admin' : undefined;
    if (nextState && !reason) return;
    try {
      await adminFetch(`/users/${u.id}/suspend`, {
        method: 'PATCH',
        body: JSON.stringify({ isSuspended: nextState, reason }),
      });
      setFeedback(`User ${u.phoneNumber} ${nextState ? 'suspended' : 'unsuspended'}.`);
      load();
      if (selectedUser?.id === u.id) openDetails(u.id);
    } catch (err: any) {
      setFeedback(err.message);
    }
  };

  const revokeSessions = async (u: any) => {
    try {
      const res = await adminFetch<{ deletedSessions: number }>(`/users/${u.id}/revoke-sessions`, { method: 'POST' });
      setFeedback(`Revoked ${res.deletedSessions} active session(s) for ${u.phoneNumber}.`);
      if (selectedUser?.id === u.id) openDetails(u.id);
    } catch (err: any) {
      setFeedback(err.message);
    }
  };

  const permanentDelete = async (u: any) => {
    const confirm = window.prompt(
      `PERMANENT ZERO-PII DELETE for ${u.phoneNumber}.\nType DELETE to permanently destroy this account:`
    );
    if (confirm !== 'DELETE') return;
    try {
      const res = await adminFetch<{ jobId: string }>(`/users/${u.id}`, { method: 'DELETE' });
      setFeedback(`Account permanently purged (Audit Job ID: ${res.jobId}).`);
      setSelectedUser(null);
      load();
    } catch (err: any) {
      setFeedback(err.message);
    }
  };

  return (
    <AdminShell title="Messenger Users" subtitle={`Total matching accounts: ${total} (100-friend cap enforced)`}>
      {feedback && (
        <div className="flex items-center justify-between rounded-xl border border-zookd-accent/40 bg-zookd-accent/10 px-4 py-2.5 text-xs text-emerald-200">
          <span>{feedback}</span>
          <button onClick={() => setFeedback('')} className="text-zookd-muted hover:text-white">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            load();
          }}
          className="flex flex-1 min-w-[240px] items-center gap-2"
        >
          <div className="relative flex-1">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-zookd-muted" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search phone, @username, or display name..."
              className="w-full rounded-lg border border-zookd-border bg-zookd-panel pl-9 pr-3 py-2 text-sm focus:border-zookd-accent focus:outline-none"
            />
          </div>
          <button type="submit" className="rounded-lg bg-zookd-accent px-4 py-2 text-xs font-semibold text-slate-950">
            Search
          </button>
        </form>

        <select
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          className="rounded-lg border border-zookd-border bg-zookd-panel px-3 py-2 text-sm text-zookd-text"
        >
          <option value="ALL">All Statuses</option>
          <option value="ONLINE">Online Now</option>
          <option value="ACTIVE">Active</option>
          <option value="SUSPENDED">Suspended</option>
        </select>
      </div>

      <div className="overflow-x-auto rounded-xl border border-zookd-border bg-zookd-panel">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-zookd-border bg-zookd-card text-xs uppercase text-zookd-muted">
            <tr>
              <th className="px-4 py-3">User</th>
              <th className="px-4 py-3">Phone (E.164)</th>
              <th className="px-4 py-3">Friends (/100)</th>
              <th className="px-4 py-3">Devices / Sessions</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zookd-border">
            {loading ? (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-zookd-muted">
                  Loading users...
                </td>
              </tr>
            ) : users.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-zookd-muted">
                  No users found.
                </td>
              </tr>
            ) : (
              users.map((u) => (
                <tr key={u.id} className="hover:bg-zookd-card/50">
                  <td className="px-4 py-3">
                    <div className="font-medium text-zookd-text">{u.profile?.displayName || 'Unnamed'}</div>
                    <div className="text-xs text-zookd-muted">@{u.profile?.username || '—'}</div>
                  </td>
                  <td className="px-4 py-3 font-mono text-xs">{u.phoneNumber}</td>
                  <td className="px-4 py-3 text-xs">
                    <span className="font-semibold">{u._count?.friendships || 0}</span> / 100
                  </td>
                  <td className="px-4 py-3 text-xs text-zookd-muted">
                    {u._count?.devices || 0} E2EE • {u._count?.sessions || 0} sessions
                  </td>
                  <td className="px-4 py-3">
                    {u.isSuspended ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/20 px-2.5 py-0.5 text-xs text-rose-300">
                        <Ban className="h-3 w-3" /> Suspended
                      </span>
                    ) : u.profile?.isOnline ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-xs text-emerald-300">
                        <CheckCircle2 className="h-3 w-3" /> Online
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full bg-slate-700/60 px-2.5 py-0.5 text-xs text-slate-300">
                        Offline
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        onClick={() => openDetails(u.id)}
                        title="Inspect User"
                        className="rounded-lg border border-zookd-border p-1.5 text-zookd-muted hover:text-zookd-text"
                      >
                        <Eye className="h-3.5 w-3.5" />
                      </button>
                      {hasPermission('users:sessions') && (
                        <button
                          onClick={() => revokeSessions(u)}
                          title="Revoke All Sessions"
                          className="rounded-lg border border-zookd-border p-1.5 text-amber-300 hover:bg-amber-500/10"
                        >
                          <KeyRound className="h-3.5 w-3.5" />
                        </button>
                      )}
                      {hasPermission('users:suspend') && (
                        <button
                          onClick={() => toggleSuspend(u)}
                          title={u.isSuspended ? 'Unsuspend User' : 'Suspend User'}
                          className="rounded-lg border border-zookd-border p-1.5 text-sky-300 hover:bg-sky-500/10"
                        >
                          <UserX className="h-3.5 w-3.5" />
                        </button>
                      )}
                      {hasPermission('users:delete') && (
                        <button
                          onClick={() => permanentDelete(u)}
                          title="Permanent Zero-PII Delete"
                          className="rounded-lg border border-rose-500/40 p-1.5 text-rose-300 hover:bg-rose-500/10"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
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

      {selectedUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-2xl max-h-[85vh] overflow-y-auto rounded-2xl border border-zookd-border bg-zookd-panel p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-zookd-border pb-3">
              <div>
                <h2 className="text-lg font-semibold">{selectedUser.profile?.displayName || selectedUser.phoneNumber}</h2>
                <p className="text-xs text-zookd-muted font-mono">
                  {selectedUser.id} • {selectedUser.phoneNumber}
                </p>
              </div>
              <button onClick={() => setSelectedUser(null)} className="text-zookd-muted hover:text-white">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="rounded-lg bg-zookd-card p-3">
                <div className="text-zookd-muted">Friends</div>
                <div className="text-base font-bold">{selectedUser._count?.friendships || 0} / 100</div>
              </div>
              <div className="rounded-lg bg-zookd-card p-3">
                <div className="text-zookd-muted">Messages Sent</div>
                <div className="text-base font-bold">{selectedUser._count?.messages || 0}</div>
              </div>
              <div className="rounded-lg bg-zookd-card p-3">
                <div className="text-zookd-muted">Chats</div>
                <div className="text-base font-bold">{selectedUser._count?.conversations || 0}</div>
              </div>
              <div className="rounded-lg bg-zookd-card p-3">
                <div className="text-zookd-muted">Theme</div>
                <div className="text-base font-bold">
                  {selectedUser.profile?.themeMode || 'DARK'} / {selectedUser.profile?.primaryColor || 'emerald'}
                </div>
              </div>
            </div>

            <div className="rounded-lg bg-zookd-card p-3 text-xs flex flex-wrap gap-4">
              <div>
                <span className="text-zookd-muted">Phone Privacy: </span>
                <span className="font-semibold">{selectedUser.profile?.phoneNumberPrivacy || 'FRIENDS_ONLY'}</span>
              </div>
              <div>
                <span className="text-zookd-muted">Last Seen: </span>
                <span className="font-semibold">{selectedUser.profile?.lastSeenPrivacy || 'EVERYONE'}</span>
              </div>
              <div>
                <span className="text-zookd-muted">Online Visible: </span>
                <span className="font-semibold">{selectedUser.profile?.isOnlineVisible === false ? 'No' : 'Yes'}</span>
              </div>
              <div>
                <span className="text-zookd-muted">Read Receipts: </span>
                <span className="font-semibold">{selectedUser.profile?.readReceiptsEnabled === false ? 'Off' : 'On'}</span>
              </div>
            </div>

            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wider text-zookd-muted mb-2">
                E2EE Devices ({selectedUser.devices?.length || 0})
              </h3>
              <div className="space-y-1.5 text-xs">
                {selectedUser.devices?.map((d: any) => (
                  <div key={d.id} className="flex items-center justify-between rounded-lg bg-zookd-card px-3 py-2">
                    <div>
                      <span className="font-medium">{d.deviceName}</span> ({d.platform}) • Reg #{d.registrationId}
                    </div>
                    <span className={d.isRevoked ? 'text-rose-400' : 'text-emerald-400'}>
                      {d.isRevoked ? 'Revoked' : `${d._count?.oneTimePreKeys || 0} OTPKs`}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wider text-zookd-muted mb-2">
                Active Sessions ({selectedUser.sessions?.length || 0})
              </h3>
              <div className="space-y-1.5 text-xs">
                {selectedUser.sessions?.map((s: any) => (
                  <div key={s.id} className="flex items-center justify-between rounded-lg bg-zookd-card px-3 py-2">
                    <span>
                      {s.platform || 'unknown'} • {s.deviceName || 'Client'}
                    </span>
                    <span className="text-zookd-muted">Expires {new Date(s.expiresAt).toLocaleDateString()}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </AdminShell>
  );
}
