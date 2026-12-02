import React, { useState, useEffect } from 'react';
import { Friendship } from '@messenger/shared';
import { useAuth } from '../../context/AuthContext';
import { Users, Plus, X, Check } from 'lucide-react';

interface NewGroupModalProps {
  isOpen: boolean;
  onClose: () => void;
  onGroupCreated: (group: any) => void;
}

export const NewGroupModal: React.FC<NewGroupModalProps> = ({
  isOpen,
  onClose,
  onGroupCreated,
}) => {
  const { api } = useAuth();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [friends, setFriends] = useState<Friendship[]>([]);
  const [selectedFriends, setSelectedFriends] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      api.getFriends().then((res) => {
        if (res.success && res.data) {
          setFriends(res.data.friends);
        }
      });
    }
  }, [isOpen]);

  const toggleSelect = (id: string) => {
    if (selectedFriends.includes(id)) {
      setSelectedFriends(selectedFriends.filter((fId) => fId !== id));
    } else {
      setSelectedFriends([...selectedFriends, id]);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    if (selectedFriends.length === 0) {
      setError('Please select at least one friend to join the group');
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const res = await api.createGroup({
        name: name.trim(),
        description: description.trim() || undefined,
        memberIds: selectedFriends,
      });
      if (res.success && res.data) {
        onGroupCreated(res.data);
        onClose();
      }
    } catch (err: any) {
      setError(err.message || 'Failed to create group');
    } finally {
      setLoading(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-black/70 backdrop-blur-sm z-50 flex items-center justify-center p-4 select-none">
      <div className="bg-wa-bg-header border border-wa-border rounded-2xl w-full max-w-md shadow-2xl overflow-hidden flex flex-col max-h-[85vh]">
        <div className="p-4 border-b border-wa-border flex items-center justify-between bg-wa-bg-header">
          <h2 className="text-lg font-medium text-wa-text-primary flex items-center gap-2">
            <Users className="w-5 h-5 text-wa-green" />
            New Group
          </h2>
          <button onClick={onClose} className="p-1.5 text-wa-text-secondary hover:text-wa-text-primary rounded-lg transition-colors">
            <X className="w-5 h-5" />
          </button>
        </div>

        {error && (
          <div className="m-4 p-3 bg-rose-500/10 border border-rose-500/20 text-rose-400 text-xs rounded-lg text-center">
            {error}
          </div>
        )}

        <form onSubmit={handleCreate} className="p-4 space-y-4 flex-1 overflow-y-auto bg-wa-bg-panel">
          <div>
            <label className="block text-xs font-medium text-wa-text-secondary uppercase tracking-wider mb-1.5">
              Group Subject *
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Project Architects"
              className="w-full px-3.5 py-2.5 bg-wa-bg-header border border-wa-border rounded-lg text-sm text-wa-text-primary focus:outline-none focus:border-wa-green"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-wa-text-secondary uppercase tracking-wider mb-1.5">
              Description (Optional)
            </label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Group description"
              className="w-full px-3.5 py-2.5 bg-wa-bg-header border border-wa-border rounded-lg text-sm text-wa-text-primary focus:outline-none focus:border-wa-green"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-wa-text-secondary uppercase tracking-wider mb-2">
              Add Members ({selectedFriends.length} selected)
            </label>

            <div className="max-h-48 overflow-y-auto divide-y divide-wa-border/60 border border-wa-border rounded-lg bg-wa-bg-header p-2">
              {friends.length === 0 ? (
                <div className="p-4 text-center text-xs text-wa-text-secondary">
                  No friends available. Connect with friends first.
                </div>
              ) : (
                friends.map((f) => {
                  const isChecked = selectedFriends.includes(f.friendId);
                  return (
                    <div
                      key={f.id}
                      onClick={() => toggleSelect(f.friendId)}
                      className="py-2 px-2 flex items-center justify-between cursor-pointer hover:bg-wa-bg-active rounded-lg transition-colors"
                    >
                      <div className="flex items-center gap-2">
                        <div className="w-8 h-8 rounded-full bg-[#6b7c85] flex items-center justify-center font-medium text-xs text-white">
                          {f.friend.profile?.displayName?.[0]?.toUpperCase() || 'U'}
                        </div>
                        <span className="text-xs font-medium text-wa-text-primary">
                          {f.friend.profile?.displayName}
                        </span>
                      </div>
                      <div
                        className={`w-5 h-5 rounded flex items-center justify-center border ${
                          isChecked
                            ? 'bg-wa-green border-wa-green text-white font-bold'
                            : 'border-wa-text-secondary/50'
                        }`}
                      >
                        {isChecked && <Check className="w-3.5 h-3.5" />}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          <button
            type="submit"
            disabled={loading || selectedFriends.length === 0}
            className="w-full py-3 bg-wa-green hover:bg-wa-green-dark text-white rounded-lg font-medium text-sm transition-all shadow-md disabled:opacity-40"
          >
            {loading ? 'Creating...' : 'Create Group'}
          </button>
        </form>
      </div>
    </div>
  );
};
