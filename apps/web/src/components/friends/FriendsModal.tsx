import React, { useState, useEffect } from 'react';
import { Friendship, FriendRequest } from '@messenger/shared';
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
  const { api, refreshUser } = useAuth();
  const [tab, setTab] = useState<'LIST' | 'ADD' | 'REQUESTS'>('LIST');
  const [friends, setFriends] = useState<Friendship[]>([]);
  const [incoming, setIncoming] = useState<FriendRequest[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<any[]>([]);
  const [friendCount, setFriendCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadData = async () => {
    try {
      const [friendsRes, requestsRes] = await Promise.all([
        api.getFriends(),
        api.getIncomingFriendRequests(),
      ]);

      if (friendsRes.success && friendsRes.data) {
        setFriends(friendsRes.data.friends);
        setFriendCount(friendsRes.data.count);
      }
      if (requestsRes.success && requestsRes.data) {
        setIncoming(requestsRes.data);
      }
    } catch {}
  };

  useEffect(() => {
    if (isOpen) {
      loadData();
    }
  }, [isOpen]);

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchQuery.trim()) return;
    setLoading(true);
    setError(null);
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

  const handleSendRequest = async (recipientId: string) => {
    try {
      await api.sendFriendRequest(recipientId);
      alert('Friend request sent!');
      handleSearch({ preventDefault: () => {} } as any);
    } catch (err: any) {
      alert(err.message || 'Failed to send request');
    }
  };

  const handleAcceptRequest = async (requestId: string) => {
    try {
      await api.acceptFriendRequest(requestId);
      await loadData();
      await refreshUser();
    } catch (err: any) {
      alert(err.message || 'Failed to accept request');
    }
  };

  const handleRejectRequest = async (requestId: string) => {
    try {
      await api.rejectFriendRequest(requestId);
      await loadData();
    } catch (err: any) {
      alert(err.message || 'Failed to reject request');
    }
  };

  const handleRemoveFriend = async (friendId: string) => {
    if (!confirm('Are you sure you want to remove this friend?')) return;
    try {
      await api.removeFriend(friendId);
      await loadData();
      await refreshUser();
    } catch (err: any) {
      alert(err.message || 'Failed to remove friend');
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-black/70 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-lg shadow-2xl overflow-hidden flex flex-col max-h-[85vh]">
        {/* Header */}
        <div className="p-4 border-b border-slate-800 flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold text-white flex items-center gap-2">
              <Users className="w-5 h-5 text-emerald-400" />
              Friends Management
            </h2>
            <div className="flex items-center gap-2 mt-1">
              <span className="text-xs text-slate-400">Strict Capacity:</span>
              <span className="text-xs font-bold text-emerald-400">
                {friendCount} / 100 Friends
              </span>
            </div>
          </div>
          <button onClick={onClose} className="p-1 text-slate-400 hover:text-white rounded-lg">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Capacity Bar */}
        <div className="w-full bg-slate-950 h-2">
          <div
            className={`h-full transition-all ${
              friendCount >= 100 ? 'bg-rose-500' : friendCount > 80 ? 'bg-amber-500' : 'bg-emerald-500'
            }`}
            style={{ width: `${Math.min(friendCount, 100)}%` }}
          />
        </div>

        {friendCount >= 100 && (
          <div className="p-2.5 bg-rose-500/10 border-b border-rose-500/20 text-rose-400 text-xs flex items-center gap-2 px-4">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>Maximum 100 friends reached. Remove friends to accept new requests.</span>
          </div>
        )}

        {/* Tabs */}
        <div className="flex border-b border-slate-800 bg-slate-950/50">
          <button
            onClick={() => setTab('LIST')}
            className={`flex-1 py-3 text-xs font-semibold tracking-wider uppercase transition-all ${
              tab === 'LIST'
                ? 'text-emerald-400 border-b-2 border-emerald-500 bg-slate-900'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            My Friends ({friends.length})
          </button>
          <button
            onClick={() => setTab('ADD')}
            className={`flex-1 py-3 text-xs font-semibold tracking-wider uppercase transition-all ${
              tab === 'ADD'
                ? 'text-emerald-400 border-b-2 border-emerald-500 bg-slate-900'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Find Friends
          </button>
          <button
            onClick={() => setTab('REQUESTS')}
            className={`flex-1 py-3 text-xs font-semibold tracking-wider uppercase relative transition-all ${
              tab === 'REQUESTS'
                ? 'text-emerald-400 border-b-2 border-emerald-500 bg-slate-900'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Requests ({incoming.length})
            {incoming.length > 0 && (
              <span className="ml-1 px-1.5 py-0.5 rounded-full bg-emerald-500 text-white text-[10px] font-bold">
                {incoming.length}
              </span>
            )}
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {tab === 'LIST' && (
            <div>
              {friends.length === 0 ? (
                <div className="py-12 text-center text-slate-500">
                  <p>You have no friends yet.</p>
                  <button
                    onClick={() => setTab('ADD')}
                    className="mt-2 text-xs text-emerald-400 hover:underline"
                  >
                    Find and add friends to chat
                  </button>
                </div>
              ) : (
                <div className="divide-y divide-slate-800/60">
                  {friends.map((f) => (
                    <div key={f.id} className="py-3 flex items-center justify-between">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-full bg-slate-800 overflow-hidden flex items-center justify-center font-bold text-white">
                          {f.friend.profile?.avatarUrl ? (
                            <img
                              src={f.friend.profile.avatarUrl}
                              alt=""
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            f.friend.profile?.displayName?.[0] || 'U'
                          )}
                        </div>
                        <div>
                          <h4 className="text-sm font-semibold text-white">
                            {f.friend.profile?.displayName}
                          </h4>
                          <span className="text-xs text-slate-400">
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
                          className="p-2 bg-emerald-600/20 text-emerald-400 hover:bg-emerald-600/30 rounded-lg text-xs flex items-center gap-1"
                        >
                          <MessageSquare className="w-4 h-4" />
                          Chat
                        </button>
                        <button
                          onClick={() => handleRemoveFriend(f.friendId)}
                          title="Remove Friend"
                          className="p-2 text-slate-500 hover:text-rose-400 hover:bg-rose-500/10 rounded-lg"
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
                  placeholder="Search by username or name..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="flex-1 bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:ring-1 focus:ring-emerald-500"
                />
                <button
                  type="submit"
                  disabled={loading}
                  className="px-4 py-2.5 bg-emerald-600 text-white rounded-xl text-sm font-medium hover:bg-emerald-500 transition-all flex items-center gap-1"
                >
                  <Search className="w-4 h-4" />
                  Search
                </button>
              </form>

              <div className="divide-y divide-slate-800/60">
                {searchResults.map((u) => (
                  <div key={u.id} className="py-3 flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-full bg-slate-800 overflow-hidden flex items-center justify-center font-bold text-white">
                        {u.profile?.avatarUrl ? (
                          <img src={u.profile.avatarUrl} alt="" className="w-full h-full object-cover" />
                        ) : (
                          u.profile?.displayName?.[0] || 'U'
                        )}
                      </div>
                      <div>
                        <h4 className="text-sm font-semibold text-white">
                          {u.profile?.displayName}
                        </h4>
                        <span className="text-xs text-slate-400">@{u.profile?.username}</span>
                      </div>
                    </div>

                    {u.relationshipStatus === 'FRIENDS' ? (
                      <span className="text-xs text-emerald-400 font-medium">Already Friends</span>
                    ) : u.relationshipStatus === 'REQUEST_SENT' ? (
                      <span className="text-xs text-slate-400 italic">Request Sent</span>
                    ) : (
                      <button
                        onClick={() => handleSendRequest(u.id)}
                        disabled={friendCount >= 100}
                        className="px-3 py-1.5 bg-emerald-600/20 text-emerald-400 hover:bg-emerald-600/30 rounded-lg text-xs font-semibold flex items-center gap-1 disabled:opacity-40"
                      >
                        <UserPlus className="w-4 h-4" />
                        Add Friend
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'REQUESTS' && (
            <div>
              {incoming.length === 0 ? (
                <div className="py-12 text-center text-slate-500">
                  <p>No incoming friend requests.</p>
                </div>
              ) : (
                <div className="divide-y divide-slate-800/60">
                  {incoming.map((r) => (
                    <div key={r.id} className="py-3 flex items-center justify-between">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-full bg-slate-800 overflow-hidden flex items-center justify-center font-bold text-white">
                          {r.sender?.profile?.avatarUrl ? (
                            <img
                              src={r.sender.profile.avatarUrl}
                              alt=""
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            r.sender?.profile?.displayName?.[0] || 'U'
                          )}
                        </div>
                        <div>
                          <h4 className="text-sm font-semibold text-white">
                            {r.sender?.profile?.displayName}
                          </h4>
                          <span className="text-xs text-slate-400">
                            @{r.sender?.profile?.username}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => handleAcceptRequest(r.id)}
                          disabled={friendCount >= 100}
                          title="Accept"
                          className="p-2 bg-emerald-600 text-white rounded-lg hover:bg-emerald-500 transition-all disabled:opacity-40"
                        >
                          <Check className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => handleRejectRequest(r.id)}
                          title="Reject"
                          className="p-2 bg-slate-800 text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 rounded-lg transition-all"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

