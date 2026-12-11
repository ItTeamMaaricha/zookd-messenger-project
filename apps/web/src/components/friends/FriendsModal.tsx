import React, { useState, useEffect } from 'react';
import { Friendship, FriendRequest, MAX_FRIENDS_LIMIT } from '@messenger/shared';
import { useAuth } from '../../context/AuthContext';
import {
  Users,
  UserPlus,
  Search,
  Check,
  X,
  UserX,
  MessageSquare,
  AlertTriangle,
  Clock,
} from 'lucide-react';

interface FriendsModalProps {
  isOpen: boolean;
  onClose: () => void;
  onStartChat: (recipientId: string) => void;
}

export const FriendsModal: React.FC<FriendsModalProps> = ({
  isOpen,
  onClose,
  onStartChat,
}) => {
  const { api, user, refreshUser } = useAuth();
  const [tab, setTab] = useState<'LIST' | 'ADD' | 'REQUESTS'>('LIST');
  const [friends, setFriends] = useState<Friendship[]>([]);
  const [incoming, setIncoming] = useState<FriendRequest[]>([]);
  const [outgoing, setOutgoing] = useState<FriendRequest[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<any[]>([]);
  const [friendCount, setFriendCount] = useState(0);
  const [maxLimit, setMaxLimit] = useState<number>(user?.maxFriends ?? MAX_FRIENDS_LIMIT);
  const [loading, setLoading] = useState(false);
  const [busyUserId, setBusyUserId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const effectiveLimit = maxLimit ?? user?.maxFriends ?? MAX_FRIENDS_LIMIT;
  const isAtFriendLimit = friendCount >= effectiveLimit;

  const loadData = async () => {
    try {
      const [friendsRes, requestsRes, outgoingRes] = await Promise.all([
        api.getFriends(),
        api.getIncomingFriendRequests(),
        api.getOutgoingFriendRequests(),
      ]);

      if (friendsRes.success && friendsRes.data) {
        setFriends(friendsRes.data.friends);
        setFriendCount(friendsRes.data.count);
        if (typeof friendsRes.data.maxLimit === 'number') {
          setMaxLimit(friendsRes.data.maxLimit);
        }
      }
      if (requestsRes.success && requestsRes.data) {
        setIncoming(requestsRes.data);
      }
      if (outgoingRes.success && outgoingRes.data) {
        setOutgoing(outgoingRes.data);
      }
    } catch {}
  };

  useEffect(() => {
    if (isOpen) {
      setError(null);
      setNotice(null);
      loadData();
    }
  }, [isOpen]);

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchQuery.trim()) return;
    setLoading(true);
    setError(null);
    setNotice(null);
    try {
      const res = await api.searchUsers(searchQuery.trim());
      if (res.success && res.data) {
        setSearchResults(res.data);
      }
    } catch (err: any) {
      setError(err.message || 'Search failed');
    } finally {
      setLoading(false);
    }
  };

  const handleSendRequest = async (recipientId: string, openChatAfter = false) => {
    if (isAtFriendLimit) {
      setError(
        `You have reached your friend limit of ${effectiveLimit} friends. You cannot add new friends or message new people.`
      );
      return;
    }
    setBusyUserId(recipientId);
    setError(null);
    setNotice(null);
    try {
      await api.sendFriendRequest(recipientId);
      await loadData();
      if (searchQuery.trim()) {
        const searchRes = await api.searchUsers(searchQuery.trim());
        if (searchRes.success && searchRes.data) {
          setSearchResults(searchRes.data);
        }
      }
      if (openChatAfter) {
        onStartChat(recipientId);
        onClose();
        return;
      }
      setNotice('Friend request sent! You can now click Message to send them a message.');
    } catch (err: any) {
      setError(err.message || 'Failed to send request');
    } finally {
      setBusyUserId(null);
    }
  };

  const handleCancelRequest = async (requestId: string) => {
    setError(null);
    try {
      await api.cancelFriendRequest(requestId);
      await loadData();
      if (searchQuery.trim()) {
        const searchRes = await api.searchUsers(searchQuery.trim());
        if (searchRes.success && searchRes.data) setSearchResults(searchRes.data);
      }
    } catch (err: any) {
      setError(err.message || 'Failed to cancel request');
    }
  };

  const handleAcceptRequest = async (requestId: string) => {
    setError(null);
    try {
      await api.acceptFriendRequest(requestId);
      await loadData();
      await refreshUser();
      if (searchQuery.trim()) {
        const searchRes = await api.searchUsers(searchQuery.trim());
        if (searchRes.success && searchRes.data) setSearchResults(searchRes.data);
      }
    } catch (err: any) {
      setError(err.message || 'Failed to accept request');
    }
  };

  const handleRejectRequest = async (requestId: string) => {
    setError(null);
    try {
      await api.rejectFriendRequest(requestId);
      await loadData();
    } catch (err: any) {
      setError(err.message || 'Failed to reject request');
    }
  };

  const handleRemoveFriend = async (friendId: string) => {
    if (!confirm('Are you sure you want to remove this friend?')) return;
    setError(null);
    try {
      await api.removeFriend(friendId);
      await loadData();
      await refreshUser();
    } catch (err: any) {
      setError(err.message || 'Failed to remove friend');
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-black/65 z-50 flex items-center justify-center p-4 select-none">
      <div className="bg-wa-bg-header border border-wa-border rounded-2xl w-full max-w-lg overflow-hidden flex flex-col max-h-[85vh]">
        {/* WhatsApp Modal Header */}
        <div className="p-4 border-b border-wa-border flex items-center justify-between bg-wa-bg-header">
          <div>
            <h2 className="text-lg font-medium text-wa-text-primary flex items-center gap-2">
              <Users className="w-5 h-5 text-wa-green" />
              Contacts & Friends
            </h2>
            <div className="flex items-center gap-2 mt-0.5">
              <span className="text-xs text-wa-text-secondary">Limit:</span>
              <span className={`text-xs font-semibold ${isAtFriendLimit ? 'text-rose-400' : 'text-wa-green'}`}>
                {friendCount} / {effectiveLimit} Friends
              </span>
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 text-wa-text-secondary hover:text-wa-text-primary rounded-lg transition-colors">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Capacity Bar */}
        <div className="w-full bg-wa-bg-panel h-1.5">
          <div
            className={`h-full transition-all ${
              isAtFriendLimit ? 'bg-rose-500' : effectiveLimit > 0 && friendCount / effectiveLimit > 0.8 ? 'bg-amber-500' : 'bg-wa-green'
            }`}
            style={{ width: `${effectiveLimit > 0 ? Math.min((friendCount / effectiveLimit) * 100, 100) : 100}%` }}
          />
        </div>

        {isAtFriendLimit && (
          <div className="p-2.5 bg-rose-500/10 border-b border-rose-500/20 text-rose-400 text-xs flex items-center gap-2 px-4">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>
              Maximum {effectiveLimit} friends reached. You cannot add or message new people until a slot is freed or your limit is raised by an admin.
            </span>
          </div>
        )}

        {error && (
          <div className="px-4 py-2 bg-rose-500/15 border-b border-rose-500/30 text-rose-300 text-xs flex items-center justify-between gap-2">
            <span>{error}</span>
            <button onClick={() => setError(null)} className="opacity-75 hover:opacity-100">✕</button>
          </div>
        )}
        {notice && (
          <div className="px-4 py-2 bg-wa-green/15 border-b border-wa-green/30 text-wa-green text-xs flex items-center justify-between gap-2">
            <span>{notice}</span>
            <button onClick={() => setNotice(null)} className="opacity-75 hover:opacity-100">✕</button>
          </div>
        )}

        {/* WhatsApp Sub Tabs */}
        <div className="flex border-b border-wa-border bg-wa-bg-panel">
          <button
            onClick={() => setTab('LIST')}
            className={`flex-1 py-3 text-xs font-medium tracking-wide uppercase transition-colors ${
              tab === 'LIST'
                ? 'text-wa-green border-b-2 border-wa-green bg-wa-bg-header'
                : 'text-wa-text-secondary hover:text-wa-text-primary'
            }`}
          >
            My Friends ({friends.length})
          </button>
          <button
            onClick={() => setTab('ADD')}
            className={`flex-1 py-3 text-xs font-medium tracking-wide uppercase transition-colors ${
              tab === 'ADD'
                ? 'text-wa-green border-b-2 border-wa-green bg-wa-bg-header'
                : 'text-wa-text-secondary hover:text-wa-text-primary'
            }`}
          >
            Find Friends
          </button>
          <button
            onClick={() => setTab('REQUESTS')}
            className={`flex-1 py-3 text-xs font-medium tracking-wide uppercase relative transition-colors ${
              tab === 'REQUESTS'
                ? 'text-wa-green border-b-2 border-wa-green bg-wa-bg-header'
                : 'text-wa-text-secondary hover:text-wa-text-primary'
            }`}
          >
            Requests ({incoming.length})
            {incoming.length > 0 && (
              <span className="ml-1.5 px-1.5 py-0.5 rounded-full bg-wa-green-light text-wa-bg-panel text-[10px] font-bold">
                {incoming.length}
              </span>
            )}
          </button>
        </div>

        {/* Content Viewport */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-wa-bg-panel">
          {tab === 'LIST' && (
            <div>
              {friends.length === 0 ? (
                <div className="py-12 text-center text-wa-text-secondary">
                  <p>You have no friends yet.</p>
                  <button
                    onClick={() => setTab('ADD')}
                    className="mt-2 text-xs text-wa-green hover:underline"
                  >
                    Find and add friends to chat
                  </button>
                </div>
              ) : (
                <div className="divide-y divide-wa-border/60">
                  {friends.map((f) => (
                    <div key={f.id} className="py-3 flex items-center justify-between">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-full bg-[#6b7c85] overflow-hidden flex items-center justify-center font-medium text-white">
                          {f.friend.profile?.avatarUrl ? (
                            <img
                              src={f.friend.profile.avatarUrl}
                              alt=""
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            f.friend.profile?.displayName?.[0]?.toUpperCase() || 'U'
                          )}
                        </div>
                        <div>
                          <h4 className="text-sm font-medium text-wa-text-primary">
                            {f.friend.profile?.displayName}
                          </h4>
                          <span className="text-xs text-wa-text-secondary">
                            @{f.friend.profile?.username}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => {
                            onStartChat(f.friendId);
                            onClose();
                          }}
                          title="Start Chat"
                          className="px-3 py-1.5 bg-wa-green/20 text-wa-green hover:bg-wa-green/30 rounded-lg text-xs font-medium flex items-center gap-1 transition-colors"
                        >
                          <MessageSquare className="w-4 h-4" />
                          Chat
                        </button>
                        <button
                          onClick={() => handleRemoveFriend(f.friendId)}
                          title="Remove Friend"
                          className="p-1.5 text-wa-text-secondary hover:text-rose-400 hover:bg-rose-500/10 rounded-lg transition-colors"
                        >
                          <UserX className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'ADD' && (
            <div>
              <form onSubmit={handleSearch} className="flex gap-2 mb-4">
                <input
                  type="text"
                  placeholder="Search by name, @username, phone number, or user ID..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="flex-1 bg-wa-bg-header border border-wa-border rounded-lg px-4 py-2.5 text-sm text-wa-text-primary placeholder-wa-text-secondary focus:outline-none focus:border-wa-green"
                />
                <button
                  type="submit"
                  disabled={loading}
                  className="px-4 py-2.5 bg-wa-green text-white rounded-lg text-sm font-medium hover:bg-wa-green-dark transition-all flex items-center gap-1"
                >
                  <Search className="w-4 h-4" />
                  Search
                </button>
              </form>

              <div className="divide-y divide-wa-border/60">
                {searchResults.map((u) => (
                  <div key={u.id} className="py-3 flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-full bg-[#6b7c85] overflow-hidden flex items-center justify-center font-medium text-white">
                        {u.profile?.avatarUrl ? (
                          <img src={u.profile.avatarUrl} alt="" className="w-full h-full object-cover" />
                        ) : (
                          u.profile?.displayName?.[0]?.toUpperCase() || 'U'
                        )}
                      </div>
                      <div>
                        <h4 className="text-sm font-medium text-wa-text-primary">
                          {u.profile?.displayName}
                        </h4>
                        <span className="text-xs text-wa-text-secondary block">
                          @{u.profile?.username}
                          {u.phoneNumber ? ` • ${u.phoneNumber}` : ''}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {u.relationshipStatus === 'FRIENDS' ? (
                        <button
                          onClick={() => {
                            onStartChat(u.id);
                            onClose();
                          }}
                          className="px-3 py-1.5 bg-wa-green/20 text-wa-green hover:bg-wa-green/30 rounded-full text-xs font-medium flex items-center gap-1 transition-colors"
                        >
                          <MessageSquare className="w-3.5 h-3.5" />
                          Chat
                        </button>
                      ) : u.relationshipStatus === 'REQUEST_SENT' ? (
                        <>
                          <button
                            onClick={() => {
                              onStartChat(u.id);
                              onClose();
                            }}
                            disabled={isAtFriendLimit}
                            title={isAtFriendLimit ? 'Friend limit reached — cannot message new people' : 'Send a message request'}
                            className="px-3 py-1.5 bg-wa-green text-white hover:bg-wa-green-dark rounded-full text-xs font-medium flex items-center gap-1 disabled:opacity-40 transition-colors"
                          >
                            <MessageSquare className="w-3.5 h-3.5" />
                            Message
                          </button>
                          {u.friendRequestId && (
                            <button
                              onClick={() => handleCancelRequest(u.friendRequestId)}
                              className="px-2.5 py-1.5 bg-wa-bg-header text-wa-text-secondary hover:text-rose-400 rounded-full text-xs font-medium transition-colors"
                            >
                              Cancel
                            </button>
                          )}
                        </>
                      ) : u.relationshipStatus === 'REQUEST_RECEIVED' ? (
                        <>
                          {u.friendRequestId && (
                            <button
                              onClick={() => handleAcceptRequest(u.friendRequestId)}
                              disabled={isAtFriendLimit}
                              className="px-3 py-1.5 bg-wa-green text-white hover:bg-wa-green-dark rounded-full text-xs font-medium flex items-center gap-1 disabled:opacity-40 transition-colors"
                            >
                              <Check className="w-3.5 h-3.5" />
                              Accept
                            </button>
                          )}
                          <button
                            onClick={() => {
                              onStartChat(u.id);
                              onClose();
                            }}
                            className="px-3 py-1.5 bg-wa-bg-header text-wa-text-primary hover:bg-wa-bg-active rounded-full text-xs font-medium transition-colors"
                          >
                            Open
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            onClick={() => handleSendRequest(u.id, false)}
                            disabled={isAtFriendLimit || busyUserId === u.id}
                            className="px-3 py-1.5 bg-wa-green/20 text-wa-green hover:bg-wa-green/30 rounded-full text-xs font-medium flex items-center gap-1 disabled:opacity-40 transition-colors"
                          >
                            <UserPlus className="w-3.5 h-3.5" />
                            Add
                          </button>
                          <button
                            onClick={() => handleSendRequest(u.id, true)}
                            disabled={isAtFriendLimit || busyUserId === u.id}
                            title={isAtFriendLimit ? 'Friend limit reached' : 'Send friend request & open chat'}
                            className="px-3 py-1.5 bg-wa-green text-white hover:bg-wa-green-dark rounded-full text-xs font-medium flex items-center gap-1 disabled:opacity-40 transition-colors"
                          >
                            <MessageSquare className="w-3.5 h-3.5" />
                            Message
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'REQUESTS' && (
            <div className="space-y-5">
              <div>
                <h3 className="text-[11px] font-semibold uppercase tracking-wider text-wa-text-secondary mb-2">
                  Incoming Requests ({incoming.length})
                </h3>
                {incoming.length === 0 ? (
                  <div className="py-6 text-center text-wa-text-secondary text-xs">
                    <p>No incoming friend requests.</p>
                  </div>
                ) : (
                  <div className="divide-y divide-wa-border/60">
                    {incoming.map((r) => (
                      <div key={r.id} className="py-3 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-10 h-10 rounded-full bg-[#6b7c85] overflow-hidden flex items-center justify-center font-medium text-white shrink-0">
                            {r.sender?.profile?.avatarUrl ? (
                              <img
                                src={r.sender.profile.avatarUrl}
                                alt=""
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              r.sender?.profile?.displayName?.[0]?.toUpperCase() || 'U'
                            )}
                          </div>
                          <div className="min-w-0">
                            <h4 className="text-sm font-medium text-wa-text-primary truncate">
                              {r.sender?.profile?.displayName}
                            </h4>
                            <span className="text-xs text-wa-text-secondary">
                              @{r.sender?.profile?.username}
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            onClick={() => {
                              onStartChat(r.senderId);
                              onClose();
                            }}
                            title="View chat / messages"
                            className="px-2.5 py-1.5 bg-wa-bg-header text-wa-text-primary hover:bg-wa-bg-active rounded-full text-xs font-medium flex items-center gap-1 transition-all"
                          >
                            <MessageSquare className="w-3.5 h-3.5" />
                            Chat
                          </button>
                          <button
                            onClick={() => handleAcceptRequest(r.id)}
                            disabled={isAtFriendLimit}
                            title="Accept"
                            className="p-2 bg-wa-green text-white font-medium rounded-full hover:bg-wa-green-dark transition-all disabled:opacity-40"
                          >
                            <Check className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => handleRejectRequest(r.id)}
                            title="Reject"
                            className="p-2 bg-wa-bg-header text-wa-text-secondary hover:text-rose-400 hover:bg-rose-500/10 rounded-full transition-all"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {outgoing.length > 0 && (
                <div>
                  <h3 className="text-[11px] font-semibold uppercase tracking-wider text-wa-text-secondary mb-2 flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5" />
                    Sent Requests ({outgoing.length})
                  </h3>
                  <div className="divide-y divide-wa-border/60">
                    {outgoing.map((r) => (
                      <div key={r.id} className="py-3 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-10 h-10 rounded-full bg-[#6b7c85] overflow-hidden flex items-center justify-center font-medium text-white shrink-0">
                            {r.recipient?.profile?.avatarUrl ? (
                              <img
                                src={r.recipient.profile.avatarUrl}
                                alt=""
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              r.recipient?.profile?.displayName?.[0]?.toUpperCase() || 'U'
                            )}
                          </div>
                          <div className="min-w-0">
                            <h4 className="text-sm font-medium text-wa-text-primary truncate">
                              {r.recipient?.profile?.displayName}
                            </h4>
                            <span className="text-xs text-wa-text-secondary">
                              @{r.recipient?.profile?.username} • Pending
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            onClick={() => {
                              onStartChat(r.recipientId);
                              onClose();
                            }}
                            disabled={isAtFriendLimit}
                            className="px-3 py-1.5 bg-wa-green text-white hover:bg-wa-green-dark rounded-full text-xs font-medium flex items-center gap-1 disabled:opacity-40 transition-colors"
                          >
                            <MessageSquare className="w-3.5 h-3.5" />
                            Message
                          </button>
                          <button
                            onClick={() => handleCancelRequest(r.id)}
                            className="px-2.5 py-1.5 bg-wa-bg-header text-wa-text-secondary hover:text-rose-400 rounded-full text-xs font-medium transition-colors"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
