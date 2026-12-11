'use client';

import React, { useEffect, useState } from 'react';
import { Ban, Eye, KeyRound, Pencil, Trash2, Users, UserX } from 'lucide-react';
import { AdminShell } from '@/components/layout/AdminShell';
import { FilterBar } from '@/components/sections/FilterBar';
import { StatusBadge } from '@/components/shared/StatusBadge';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardContent,
  ConfirmDialog,
  DataTable,
  type DataTableColumn,
  Dialog,
  Field,
  InfoTile,
  Input,
  Progress,
  Select,
} from '@/components/ui';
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
  const [limitInput, setLimitInput] = useState<string>('100');
  const [savingLimit, setSavingLimit] = useState(false);
  const [feedback, setFeedback] = useState<{ text: string; tone: 'success' | 'destructive' } | null>(null);

  // Confirm dialogs replacing window.prompt
  const [suspendTarget, setSuspendTarget] = useState<any>(null);
  const [deleteTarget, setDeleteTarget] = useState<any>(null);
  const [editLimitTarget, setEditLimitTarget] = useState<any>(null);

  const load = async () => {
    setLoading(true);
    try {
      const q = new URLSearchParams({ search, status, limit: '50' }).toString();
      const data = await adminFetch<{ users: any[]; total: number }>(`/users?${q}`);
      setUsers(data.users);
      setTotal(data.total);
    } catch (err: any) {
      setFeedback({ text: err.message, tone: 'destructive' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [status]);

  const openDetails = async (id: string) => {
    try {
      const detail = await adminFetch<any>(`/users/${id}`);
      setSelectedUser(detail);
      setLimitInput(String(detail.maxFriends ?? 100));
    } catch (err: any) {
      setFeedback({ text: err.message, tone: 'destructive' });
    }
  };

  const saveFriendLimit = async (userId: string, newLimit: number, label: string) => {
    const parsed = Math.floor(Number(newLimit));
    if (!Number.isFinite(parsed) || parsed < 0 || parsed > 10000) {
      setFeedback({ text: 'Friend limit must be a whole number between 0 and 10,000.', tone: 'destructive' });
      return;
    }
    setSavingLimit(true);
    try {
      await adminFetch(`/users/${userId}/friend-limit`, {
        method: 'PATCH',
        body: JSON.stringify({ maxFriends: parsed }),
      });
      setFeedback({ text: `Updated friend limit for ${label} to ${parsed} friends.`, tone: 'success' });
      await load();
      if (selectedUser?.id === userId) {
        await openDetails(userId);
      }
      setEditLimitTarget(null);
    } catch (err: any) {
      setFeedback({ text: err.message, tone: 'destructive' });
    } finally {
      setSavingLimit(false);
    }
  };

  const handleConfirmSuspend = async (reason?: string) => {
    if (!suspendTarget) return;
    const nextState = !suspendTarget.isSuspended;
    try {
      await adminFetch(`/users/${suspendTarget.id}/suspend`, {
        method: 'PATCH',
        body: JSON.stringify({ isSuspended: nextState, reason: reason || 'Policy violation' }),
      });
      setFeedback({
        text: `User ${suspendTarget.phoneNumber} ${nextState ? 'suspended' : 'unsuspended'}.`,
        tone: 'success',
      });
      const targetId = suspendTarget.id;
      setSuspendTarget(null);
      await load();
      if (selectedUser?.id === targetId) openDetails(targetId);
    } catch (err: any) {
      setFeedback({ text: err.message, tone: 'destructive' });
    }
  };

  const revokeSessions = async (u: any) => {
    try {
      const res = await adminFetch<{ deletedSessions: number }>(`/users/${u.id}/revoke-sessions`, { method: 'POST' });
      setFeedback({
        text: `Revoked ${res.deletedSessions} active session(s) for ${u.phoneNumber}.`,
        tone: 'success',
      });
      if (selectedUser?.id === u.id) openDetails(u.id);
    } catch (err: any) {
      setFeedback({ text: err.message, tone: 'destructive' });
    }
  };

  const handleConfirmPermanentDelete = async () => {
    if (!deleteTarget) return;
    try {
      const res = await adminFetch<{ jobId: string }>(`/users/${deleteTarget.id}`, { method: 'DELETE' });
      setFeedback({
        text: `Account permanently purged (Audit Job ID: ${res.jobId}).`,
        tone: 'success',
      });
      if (selectedUser?.id === deleteTarget.id) setSelectedUser(null);
      setDeleteTarget(null);
      load();
    } catch (err: any) {
      setFeedback({ text: err.message, tone: 'destructive' });
    }
  };

  const columns: DataTableColumn<any>[] = [
    {
      key: 'user',
      header: 'User',
      render: (u) => (
        <div>
          <div className="font-medium text-foreground">{u.profile?.displayName || 'Unnamed'}</div>
          <div className="text-[11px] text-muted-foreground">@{u.profile?.username || '—'}</div>
        </div>
      ),
    },
    {
      key: 'phone',
      header: 'Phone (E.164)',
      render: (u) => <span className="font-mono text-xs text-foreground">{u.phoneNumber}</span>,
    },
    {
      key: 'friends',
      header: 'Friends / Limit',
      render: (u) => {
        const fCount = u._count?.friendships || 0;
        const fLimit = u.maxFriends ?? 100;
        const atCap = fCount >= fLimit;
        return (
          <div className="inline-flex items-center gap-2">
            <span className={atCap ? 'font-semibold text-rose-300' : 'font-semibold text-foreground'}>
              {fCount} / {fLimit}
            </span>
            {atCap && (
              <Badge variant="destructive" size="sm">
                Full
              </Badge>
            )}
            {hasPermission('users:limit') && (
              <Button
                variant="ghost"
                size="icon"
                className="h-6 w-6"
                title="Edit user friend limit"
                onClick={() => {
                  setLimitInput(String(fLimit));
                  setEditLimitTarget(u);
                }}
              >
                <Pencil className="h-3 w-3" />
              </Button>
            )}
          </div>
        );
      },
    },
    {
      key: 'devices',
      header: 'Devices / Sessions',
      render: (u) => (
        <span className="text-muted-foreground">
          {u._count?.devices || 0} E2EE • {u._count?.sessions || 0} sessions
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (u) =>
        u.isSuspended ? (
          <StatusBadge status="SUSPENDED" />
        ) : u.profile?.isOnline ? (
          <StatusBadge status="ONLINE" />
        ) : (
          <StatusBadge status="OFFLINE" />
        ),
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (u) => (
        <div className="inline-flex items-center gap-1.5">
          <Button variant="icon" size="icon" title="Inspect User" onClick={() => openDetails(u.id)}>
            <Eye className="h-3.5 w-3.5" />
          </Button>
          {hasPermission('users:sessions') && (
            <Button
              variant="icon"
              size="icon"
              className="text-amber-300 hover:bg-amber-500/10"
              title="Revoke All Sessions"
              onClick={() => revokeSessions(u)}
            >
              <KeyRound className="h-3.5 w-3.5" />
            </Button>
          )}
          {hasPermission('users:suspend') && (
            <Button
              variant="icon"
              size="icon"
              className="text-sky-300 hover:bg-sky-500/10"
              title={u.isSuspended ? 'Unsuspend User' : 'Suspend User'}
              onClick={() => setSuspendTarget(u)}
            >
              {u.isSuspended ? <Ban className="h-3.5 w-3.5" /> : <UserX className="h-3.5 w-3.5" />}
            </Button>
          )}
          {hasPermission('users:delete') && (
            <Button
              variant="destructive"
              size="icon"
              title="Permanent Zero-PII Delete"
              onClick={() => setDeleteTarget(u)}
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
      title="Messenger Users"
      subtitle={`Total matching accounts: ${total} (Default 100-friend cap, editable per user)`}
    >
      {feedback && (
        <Alert variant={feedback.tone} onClose={() => setFeedback(null)}>
          {feedback.text}
        </Alert>
      )}

      <FilterBar
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search phone, @username, UUID, or display name..."
        onSubmit={load}
      >
        <Select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Filter by status">
          <option value="ALL">All Statuses</option>
          <option value="ONLINE">Online Now</option>
          <option value="ACTIVE">Active</option>
          <option value="SUSPENDED">Suspended</option>
        </Select>
      </FilterBar>

      <DataTable
        columns={columns}
        data={users}
        rowKey={(u) => u.id}
        loading={loading}
        emptyTitle="No users found"
        emptyDescription="Try clearing your search or status filter."
      />

      {/* User Inspection Dialog */}
      <Dialog
        open={Boolean(selectedUser)}
        onClose={() => setSelectedUser(null)}
        title={selectedUser?.profile?.displayName || selectedUser?.phoneNumber || 'User Details'}
        description={selectedUser ? `${selectedUser.id} • ${selectedUser.phoneNumber}` : undefined}
        size="lg"
      >
        {selectedUser && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <InfoTile
                label="Friends"
                value={`${selectedUser._count?.friendships || 0} / ${selectedUser.maxFriends ?? 100}`}
                tone={
                  (selectedUser._count?.friendships || 0) >= (selectedUser.maxFriends ?? 100)
                    ? 'destructive'
                    : 'default'
                }
              />
              <InfoTile label="Messages Sent" value={selectedUser._count?.messages || 0} />
              <InfoTile label="Chats" value={selectedUser._count?.conversations || 0} />
              <InfoTile
                label="Theme"
                value={`${selectedUser.profile?.themeMode || 'DARK'} / ${selectedUser.profile?.primaryColor || 'emerald'}`}
              />
            </div>

            {hasPermission('users:limit') && (
              <Card variant="compact">
                <CardContent className="p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      <Users className="h-3.5 w-3.5 text-primary" />
                      Editable Friend Limit (Default: 100)
                    </div>
                    <span className="text-xs text-muted-foreground">
                      Current usage: {selectedUser._count?.friendships || 0} / {selectedUser.maxFriends ?? 100}
                    </span>
                  </div>
                  <Progress
                    value={selectedUser._count?.friendships || 0}
                    max={selectedUser.maxFriends ?? 100}
                    tone={
                      (selectedUser._count?.friendships || 0) >= (selectedUser.maxFriends ?? 100)
                        ? 'destructive'
                        : 'primary'
                    }
                  />
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      saveFriendLimit(
                        selectedUser.id,
                        Number(limitInput),
                        selectedUser.profile?.displayName || selectedUser.phoneNumber
                      );
                    }}
                    className="flex flex-wrap items-center gap-2"
                  >
                    <Input
                      type="number"
                      min={0}
                      max={10000}
                      value={limitInput}
                      onChange={(e) => setLimitInput(e.target.value)}
                      containerClassName="w-28"
                      className="font-mono"
                    />
                    <Button type="submit" size="sm" loading={savingLimit}>
                      Save Limit
                    </Button>
                    <div className="flex flex-wrap items-center gap-1 ml-auto">
                      {[10, 50, 100, 250, 500].map((preset) => (
                        <Button
                          key={preset}
                          type="button"
                          size="xs"
                          variant={Number(limitInput) === preset ? 'soft' : 'outline'}
                          onClick={() => setLimitInput(String(preset))}
                        >
                          {preset}
                        </Button>
                      ))}
                    </div>
                  </form>
                </CardContent>
              </Card>
            )}

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <InfoTile label="Phone Privacy" value={selectedUser.profile?.phoneNumberPrivacy || 'FRIENDS_ONLY'} />
              <InfoTile label="Last Seen" value={selectedUser.profile?.lastSeenPrivacy || 'EVERYONE'} />
              <InfoTile
                label="Online Visible"
                value={selectedUser.profile?.isOnlineVisible === false ? 'No' : 'Yes'}
              />
              <InfoTile
                label="Read Receipts"
                value={selectedUser.profile?.readReceiptsEnabled === false ? 'Off' : 'On'}
              />
            </div>

            <div className="space-y-2">
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                E2EE Devices ({selectedUser.devices?.length || 0})
              </h3>
              <div className="space-y-1.5 text-xs">
                {selectedUser.devices?.map((d: any) => (
                  <Card key={d.id} variant="compact" className="flex items-center justify-between px-3 py-2">
                    <div>
                      <span className="font-medium text-foreground">{d.deviceName}</span> ({d.platform}) • Reg #
                      {d.registrationId}
                    </div>
                    <StatusBadge
                      status={d.isRevoked ? 'REVOKED' : 'ACTIVE'}
                      label={d.isRevoked ? 'Revoked' : `${d._count?.oneTimePreKeys || 0} OTPKs`}
                      size="sm"
                    />
                  </Card>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Active Sessions ({selectedUser.sessions?.length || 0})
              </h3>
              <div className="space-y-1.5 text-xs">
                {selectedUser.sessions?.map((s: any) => (
                  <Card key={s.id} variant="compact" className="flex items-center justify-between px-3 py-2">
                    <span className="text-foreground">
                      {s.platform || 'unknown'} • {s.deviceName || 'Client'}
                    </span>
                    <span className="text-muted-foreground">
                      Expires {new Date(s.expiresAt).toLocaleDateString()}
                    </span>
                  </Card>
                ))}
              </div>
            </div>
          </div>
        )}
      </Dialog>

      {/* Quick Edit Friend Limit Dialog */}
      <Dialog
        open={Boolean(editLimitTarget)}
        onClose={() => setEditLimitTarget(null)}
        title="Edit User Friend Limit"
        description={editLimitTarget ? `${editLimitTarget.profile?.displayName || editLimitTarget.phoneNumber}` : undefined}
        size="sm"
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setEditLimitTarget(null)}>
              Cancel
            </Button>
            <Button
              size="sm"
              loading={savingLimit}
              onClick={() =>
                editLimitTarget &&
                saveFriendLimit(
                  editLimitTarget.id,
                  Number(limitInput),
                  editLimitTarget.profile?.displayName || editLimitTarget.phoneNumber
                )
              }
            >
              Save Limit
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <Field
            label="Maximum Allowed Friends (0 – 10,000)"
            helperText="Default limit is 100. Changes apply immediately via Socket.IO."
          >
            <Input
              type="number"
              min={0}
              max={10000}
              value={limitInput}
              onChange={(e) => setLimitInput(e.target.value)}
              className="font-mono"
            />
          </Field>
          <div className="flex flex-wrap gap-1.5">
            {[10, 50, 100, 250, 500].map((preset) => (
              <Button
                key={preset}
                type="button"
                size="xs"
                variant={Number(limitInput) === preset ? 'soft' : 'outline'}
                onClick={() => setLimitInput(String(preset))}
              >
                {preset}
              </Button>
            ))}
          </div>
        </div>
      </Dialog>

      {/* Suspend / Unsuspend Confirm Dialog */}
      <ConfirmDialog
        open={Boolean(suspendTarget)}
        onClose={() => setSuspendTarget(null)}
        onConfirm={handleConfirmSuspend}
        title={suspendTarget?.isSuspended ? 'Unsuspend User' : 'Suspend User'}
        description={
          suspendTarget?.isSuspended
            ? `Restore messenger access for ${suspendTarget.phoneNumber}?`
            : `Suspend ${suspendTarget?.phoneNumber} and immediately evict all active sessions & sockets.`
        }
        confirmLabel={suspendTarget?.isSuspended ? 'Unsuspend' : 'Suspend User'}
        confirmVariant={suspendTarget?.isSuspended ? 'primary' : 'destructive'}
        promptLabel={suspendTarget?.isSuspended ? undefined : 'Suspension Reason'}
        defaultPromptValue="Policy violation"
      />

      {/* Permanent Zero-PII Delete Confirm Dialog */}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleConfirmPermanentDelete}
        title="Permanent Zero-PII Account Deletion"
        description={`Irreversibly destroy all personal data, messages, friendships, devices, and uploaded media for ${deleteTarget?.phoneNumber}. This action cannot be undone.`}
        confirmLabel="Permanently Delete"
        confirmVariant="destructive"
        requireExactText="DELETE"
      />
    </AdminShell>
  );
}
