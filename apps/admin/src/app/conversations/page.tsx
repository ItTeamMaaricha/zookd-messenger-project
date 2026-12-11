'use client';

import React, { useEffect, useState } from 'react';
import { MessageSquare, Trash2, UserMinus, Users } from 'lucide-react';
import { AdminShell } from '@/components/layout/AdminShell';
import { FilterBar } from '@/components/sections/FilterBar';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardContent,
  ConfirmDialog,
  EmptyState,
  Select,
  Spinner,
} from '@/components/ui';
import { useAdminAuth } from '@/context/AdminAuthContext';
import { adminFetch } from '@/lib/api';

export default function ConversationsPage() {
  const { hasPermission } = useAdminAuth();
  const [items, setItems] = useState<any[]>([]);
  const [type, setType] = useState('ALL');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState<{ text: string; tone: 'success' | 'destructive' } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; label: string } | null>(null);
  const [removeTarget, setRemoveTarget] = useState<{ convId: string; userId: string; name: string } | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const q = new URLSearchParams({ type, search, limit: '50' }).toString();
      const data = await adminFetch<{ conversations: any[] }>(`/conversations?${q}`);
      setItems(data.conversations);
    } catch (err: any) {
      setMsg({ text: err.message, tone: 'destructive' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [type]);

  const confirmDeleteConv = async () => {
    if (!deleteTarget) return;
    try {
      await adminFetch(`/conversations/${deleteTarget.id}`, { method: 'DELETE' });
      setMsg({ text: `Deleted conversation "${deleteTarget.label}".`, tone: 'success' });
      setDeleteTarget(null);
      load();
    } catch (err: any) {
      setMsg({ text: err.message, tone: 'destructive' });
    }
  };

  const confirmRemoveMember = async () => {
    if (!removeTarget) return;
    try {
      await adminFetch(`/conversations/${removeTarget.convId}/members/${removeTarget.userId}`, { method: 'DELETE' });
      setMsg({ text: `Removed ${removeTarget.name} from group.`, tone: 'success' });
      setRemoveTarget(null);
      load();
    } catch (err: any) {
      setMsg({ text: err.message, tone: 'destructive' });
    }
  };

  return (
    <AdminShell
      title="Chats & Groups"
      subtitle="E2EE server-blind conversation metadata & group moderation (max 200 members)"
    >
      {msg && (
        <Alert variant={msg.tone} onClose={() => setMsg(null)}>
          {msg.text}
        </Alert>
      )}

      <FilterBar
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search group name..."
        onSubmit={load}
        submitLabel="Filter"
      >
        <Select value={type} onChange={(e) => setType(e.target.value)} aria-label="Filter by conversation type">
          <option value="ALL">All Types</option>
          <option value="GROUP">Groups Only</option>
          <option value="PRIVATE">Private 1-on-1</option>
        </Select>
      </FilterBar>

      {loading ? (
        <div className="flex items-center justify-center py-14">
          <Spinner size="lg" />
        </div>
      ) : items.length === 0 ? (
        <Card>
          <EmptyState title="No conversations match your filter" />
        </Card>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {items.map((c) => {
            const label =
              c.type === 'GROUP'
                ? c.name || 'Unnamed Group'
                : c.participants.map((p: any) => p.user?.profile?.displayName || p.user?.phoneNumber).join(' ↔ ');
            return (
              <Card key={c.id}>
                <CardContent className="p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        {c.type === 'GROUP' ? (
                          <Users className="h-4 w-4 text-primary shrink-0" />
                        ) : (
                          <MessageSquare className="h-4 w-4 text-sky-400 shrink-0" />
                        )}
                        <span className="font-semibold text-sm text-foreground truncate">{label}</span>
                        <Badge variant="outline" size="sm">
                          {c.type}
                        </Badge>
                      </div>
                      <div className="text-xs text-muted-foreground mt-1">
                        {c._count?.messages || 0} messages • {c.participants?.length || 0} participants
                      </div>
                    </div>
                    {hasPermission('conversations:moderate') && (
                      <Button
                        variant="destructive"
                        size="icon"
                        onClick={() => setDeleteTarget({ id: c.id, label })}
                        title="Delete Conversation"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {c.participants?.map((p: any) => {
                      const pName = p.user?.profile?.displayName || p.user?.phoneNumber;
                      return (
                        <Badge key={p.id} variant="secondary" size="md" className="rounded-lg">
                          <span>{pName}</span>
                          {c.type === 'GROUP' && hasPermission('conversations:moderate') && (
                            <button
                              type="button"
                              onClick={() => setRemoveTarget({ convId: c.id, userId: p.userId, name: pName })}
                              className="ml-1 text-rose-300 hover:text-rose-200 transition-colors"
                              title="Remove from group"
                            >
                              <UserMinus className="h-3 w-3" />
                            </button>
                          )}
                        </Badge>
                      );
                    })}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={confirmDeleteConv}
        title="Delete Conversation"
        description={`Delete conversation "${deleteTarget?.label}" and all of its stored message metadata?`}
        confirmLabel="Delete Conversation"
      />

      <ConfirmDialog
        open={Boolean(removeTarget)}
        onClose={() => setRemoveTarget(null)}
        onConfirm={confirmRemoveMember}
        title="Remove Group Member"
        description={`Remove ${removeTarget?.name} from this group? Group E2EE keys will rotate automatically.`}
        confirmLabel="Remove Member"
      />
    </AdminShell>
  );
}
