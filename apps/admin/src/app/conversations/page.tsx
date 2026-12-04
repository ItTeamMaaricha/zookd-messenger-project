'use client';

import React, { useEffect, useState } from 'react';
import { MessageSquare, Trash2, UserMinus, Users } from 'lucide-react';
import { AdminShell } from '@/components/AdminShell';
import { useAdminAuth } from '@/context/AdminAuthContext';
import { adminFetch } from '@/lib/api';

export default function ConversationsPage() {
  const { hasPermission } = useAdminAuth();
  const [items, setItems] = useState<any[]>([]);
  const [type, setType] = useState('ALL');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState('');

  const load = async () => {
    setLoading(true);
    try {
      const q = new URLSearchParams({ type, search, limit: '50' }).toString();
      const data = await adminFetch<{ conversations: any[] }>(`/conversations?${q}`);
      setItems(data.conversations);
    } catch (err: any) {
      setMsg(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [type]);

  const deleteConv = async (id: string, label: string) => {
    if (!window.confirm(`Delete conversation "${label}" and all its messages?`)) return;
    await adminFetch(`/conversations/${id}`, { method: 'DELETE' });
    setMsg(`Deleted conversation ${label}.`);
    load();
  };

  const removeMember = async (convId: string, userId: string, name: string) => {
    if (!window.confirm(`Remove ${name} from this group?`)) return;
    await adminFetch(`/conversations/${convId}/members/${userId}`, { method: 'DELETE' });
    setMsg(`Removed ${name} from group.`);
    load();
  };

  return (
    <AdminShell title="Chats & Groups" subtitle="E2EE server-blind conversation metadata & group moderation (max 200 members)">
      {msg && <div className="rounded-lg border border-zookd-accent/40 bg-zookd-accent/10 px-4 py-2 text-xs text-emerald-200">{msg}</div>}

      <div className="flex flex-wrap items-center gap-3">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            load();
          }}
          className="flex flex-1 min-w-[220px] gap-2"
        >
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search group name..."
            className="flex-1 rounded-lg border border-zookd-border bg-zookd-panel px-3 py-2 text-sm focus:border-zookd-accent focus:outline-none"
          />
          <button type="submit" className="rounded-lg bg-zookd-accent px-4 py-2 text-xs font-semibold text-slate-950">
            Filter
          </button>
        </form>
        <select
          value={type}
          onChange={(e) => setType(e.target.value)}
          className="rounded-lg border border-zookd-border bg-zookd-panel px-3 py-2 text-sm"
        >
          <option value="ALL">All Types</option>
          <option value="GROUP">Groups Only</option>
          <option value="PRIVATE">Private 1-on-1</option>
        </select>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {loading ? (
          <div className="text-sm text-zookd-muted">Loading conversations...</div>
        ) : (
          items.map((c) => {
            const label =
              c.type === 'GROUP'
                ? c.name || 'Unnamed Group'
                : c.participants.map((p: any) => p.user?.profile?.displayName || p.user?.phoneNumber).join(' ↔ ');
            return (
              <div key={c.id} className="rounded-xl border border-zookd-border bg-zookd-panel p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      {c.type === 'GROUP' ? (
                        <Users className="h-4 w-4 text-zookd-accent" />
                      ) : (
                        <MessageSquare className="h-4 w-4 text-sky-400" />
                      )}
                      <span className="font-semibold text-sm">{label}</span>
                      <span className="rounded bg-zookd-card px-1.5 py-0.5 text-[10px] text-zookd-muted">{c.type}</span>
                    </div>
                    <div className="text-xs text-zookd-muted mt-1">
                      {c._count?.messages || 0} messages • {c.participants?.length || 0} participants
                    </div>
                  </div>
                  {hasPermission('conversations:moderate') && (
                    <button
                      onClick={() => deleteConv(c.id, label)}
                      className="rounded-lg border border-rose-500/40 p-1.5 text-rose-300 hover:bg-rose-500/10"
                      title="Delete Conversation"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {c.participants?.map((p: any) => (
                    <span
                      key={p.id}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-zookd-card px-2.5 py-1 text-xs"
                    >
                      <span>{p.user?.profile?.displayName || p.user?.phoneNumber}</span>
                      {c.type === 'GROUP' && hasPermission('conversations:moderate') && (
                        <button
                          onClick={() => removeMember(c.id, p.userId, p.user?.profile?.displayName || p.user?.phoneNumber)}
                          className="text-rose-300 hover:text-rose-200"
                          title="Remove from group"
                        >
                          <UserMinus className="h-3 w-3" />
                        </button>
                      )}
                    </span>
                  ))}
                </div>
              </div>
            );
          })
        )}
      </div>
    </AdminShell>
  );
}
