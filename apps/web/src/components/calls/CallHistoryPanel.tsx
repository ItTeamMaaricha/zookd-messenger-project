import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, Phone, PhoneMissed, RefreshCw, Users, Video } from 'lucide-react';
import { CallMode, CallRecord, CallStatus, CallType } from '@messenger/shared';
import { useAuth } from '../../context/AuthContext';
import { useSocket } from '../../context/SocketContext';
import { ContactListSkeleton } from '../ui/LoadingSkeleton';

function formatCallDate(value: string) {
  const date = new Date(value);
  return `${date.toLocaleDateString()} · ${date.toLocaleTimeString([], {
    hour: 'numeric',
    minute: '2-digit',
  })}`;
}

function formatDuration(seconds?: number | null) {
  if (!seconds) return 'No answer';
  const minutes = Math.floor(seconds / 60);
  const remainder = seconds % 60;
  return minutes ? `${minutes}m ${remainder}s` : `${remainder}s`;
}

export const CallHistoryPanel: React.FC = () => {
  const { api, user } = useAuth();
  const { initiateAudioCall, initiateVideoCall, initiateGroupAudioCall, initiateGroupVideoCall } = useSocket();
  const [calls, setCalls] = useState<CallRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadCalls = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await api.getCallHistory();
      if (!response.success || !response.data) {
        throw new Error(response.message || 'Unable to load call history');
      }
      setCalls(response.data);
    } catch (err: any) {
      setError(err?.message || 'Unable to load call history');
    } finally {
      setLoading(false);
    }
  }, [api]);

  useEffect(() => {
    void loadCalls();
  }, [loadCalls]);

  const orderedCalls = useMemo(
    () => calls.slice().sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()),
    [calls]
  );

  return (
    <section className="h-full w-[360px] max-w-[42vw] shrink-0 border-r border-wa-border bg-wa-bg-panel flex flex-col">
      <header className="flex items-center justify-between border-b border-wa-border px-5 py-5 bg-wa-bg-header">
        <div>
          <h1 className="text-lg font-semibold text-wa-text-primary">Calls</h1>
          <p className="text-xs text-wa-text-secondary mt-1">Recent voice & video call activity</p>
        </div>
        <button
          type="button"
          onClick={() => void loadCalls()}
          disabled={loading}
          aria-label="Refresh call history"
          className="p-2 rounded-full text-wa-text-secondary hover:text-wa-green hover:bg-wa-bg-active disabled:opacity-50"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </header>

      {error && (
        <div role="alert" className="mx-4 mt-4 rounded-xl border border-rose-500/30 bg-rose-950/30 p-3 text-xs text-rose-200">
          {error}
        </div>
      )}

      <div className="flex-1 overflow-y-auto divide-y divide-wa-border">
        {loading && orderedCalls.length === 0 ? (
          <ContactListSkeleton label="Loading call history..." />
        ) : !loading && orderedCalls.length === 0 ? (
          <div className="px-8 py-16 text-center">
            <Phone className="w-9 h-9 mx-auto text-wa-text-secondary opacity-60" />
            <p className="mt-3 text-sm font-medium text-wa-text-primary">No calls yet</p>
            <p className="mt-1 text-xs text-wa-text-secondary">Calls you make or receive will show here.</p>
          </div>
        ) : (
          orderedCalls.map((call) => {
            const outgoing = call.callerId === user?.id;
            const peer = outgoing ? call.recipient : call.caller;
            const missed =
              call.status === CallStatus.MISSED || call.status === CallStatus.REJECTED;
            const isVideoCall = call.callType === CallType.VIDEO;
            const name =
              call.mode === CallMode.SFU_GROUP
                ? `Group ${isVideoCall ? 'video' : 'audio'} call`
                : peer?.profile?.displayName || 'Unknown contact';
            const Icon =
              call.mode === CallMode.SFU_GROUP
                ? Users
                : isVideoCall && !missed
                  ? Video
                  : missed
                    ? PhoneMissed
                    : outgoing
                      ? ArrowUpRight
                      : ArrowDownLeft;

            return (
              <article key={call.id} className="flex items-center gap-3 px-4 py-3 hover:bg-wa-bg-active/60">
                <div
                  className={`w-10 h-10 shrink-0 rounded-full flex items-center justify-center ${
                    missed ? 'bg-rose-500/10 text-rose-400' : 'bg-wa-green/10 text-wa-green'
                  }`}
                >
                  <Icon className="w-[18px] h-[18px]" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-wa-text-primary flex items-center gap-1.5">
                    <span className="truncate">{name}</span>
                    {isVideoCall && (
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-wa-green/15 text-wa-green font-medium shrink-0">
                        Video
                      </span>
                    )}
                  </p>
                  <p className="truncate text-[11px] text-wa-text-secondary mt-0.5">
                    {outgoing ? 'Outgoing' : 'Incoming'} · {call.status.toLowerCase()} · {formatCallDate(call.createdAt)}
                  </p>
                  <p className="text-[11px] text-wa-text-secondary mt-0.5">{formatDuration(call.durationSeconds)}</p>
                </div>
                {call.mode !== CallMode.SFU_GROUP ? (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => void initiateVideoCall(outgoing ? call.recipientId : call.callerId, call.conversationId || undefined)}
                      aria-label={`Video call ${name}`}
                      title={`Video call ${name}`}
                      className="w-8 h-8 shrink-0 rounded-full flex items-center justify-center text-wa-green hover:bg-wa-green/10"
                    >
                      <Video className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void initiateAudioCall(outgoing ? call.recipientId : call.callerId, call.conversationId || undefined)}
                      aria-label={`Audio call ${name}`}
                      title={`Audio call ${name}`}
                      className="w-8 h-8 shrink-0 rounded-full flex items-center justify-center text-wa-green hover:bg-wa-green/10"
                    >
                      <Phone className="w-4 h-4" />
                    </button>
                  </div>
                ) : call.conversationId ? (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => void initiateGroupVideoCall(call.conversationId!)}
                      aria-label="Start group video call"
                      title="Start group video call"
                      className="w-8 h-8 shrink-0 rounded-full flex items-center justify-center text-wa-green hover:bg-wa-green/10"
                    >
                      <Video className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void initiateGroupAudioCall(call.conversationId!)}
                      aria-label="Start group audio call"
                      title="Start group audio call"
                      className="w-8 h-8 shrink-0 rounded-full flex items-center justify-center text-wa-green hover:bg-wa-green/10"
                    >
                      <Phone className="w-4 h-4" />
                    </button>
                  </div>
                ) : null}
              </article>
            );
          })
        )}
      </div>
    </section>
  );
};
