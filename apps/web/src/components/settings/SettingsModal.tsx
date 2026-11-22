import React, { useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import {
  ACCOUNT_DELETION_CONFIRM_PHRASE,
  MAX_FRIENDS_LIMIT,
} from '@messenger/shared';
import {
  Settings,
  User,
  Shield,
  Trash2,
  AlertOctagon,
  X,
  LogOut,
  Check,
} from 'lucide-react';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({ isOpen, onClose }) => {
  const { user, api, logout, updateProfile } = useAuth();
  const [displayName, setDisplayName] = useState(user?.profile?.displayName || '');
  const [bio, setBio] = useState(user?.profile?.bio || '');
  const [saving, setSaving] = useState(false);

  // Master Account Deletion State
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deletionStep, setDeletionStep] = useState<'WARNING' | 'OTP'>('WARNING');
  const [deletionOtp, setDeletionOtp] = useState('');
  const [confirmationPhrase, setConfirmationPhrase] = useState('');
  const [deletionLoading, setDeletionLoading] = useState(false);
  const [deletionError, setDeletionError] = useState<string | null>(null);
  const [devOtp, setDevOtp] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await updateProfile({ displayName, bio });
      alert('Profile updated successfully');
    } catch (err: any) {
      alert(err.message || 'Failed to update profile');
    } finally {
      setSaving(false);
    }
  };

  const handleRequestDeletionOtp = async () => {
    setDeletionLoading(true);
    setDeletionError(null);
    try {
      const res = await api.requestAccountDeletion();
      if (res.data?.devOtp) {
        setDevOtp(res.data.devOtp);
      }
      setDeletionStep('OTP');
    } catch (err: any) {
      setDeletionError(err.message || 'Failed to request deletion code');
    } finally {
      setDeletionLoading(false);
    }
  };

  const handleConfirmMasterDeletion = async (e: React.FormEvent) => {
    e.preventDefault();
    setDeletionLoading(true);
    setDeletionError(null);
    try {
      await api.confirmAccountDeletion(deletionOtp, confirmationPhrase);
      alert('Your account and all associated personal data have been permanently destroyed.');
      window.location.reload();
    } catch (err: any) {
      setDeletionError(err.message || 'Permanent deletion failed');
      setDeletionLoading(false);
    }
  };

  return (
    <>
      <div className="fixed inset-0 bg-black/70 backdrop-blur-sm z-50 flex items-center justify-center p-4">
        <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-lg shadow-2xl overflow-hidden flex flex-col max-h-[85vh]">
          {/* Header */}
          <div className="p-4 border-b border-slate-800 flex items-center justify-between">
            <h2 className="text-lg font-bold text-white flex items-center gap-2">
              <Settings className="w-5 h-5 text-yellow-400" />
              Settings & Privacy
            </h2>
            <button onClick={onClose} className="p-1 text-slate-400 hover:text-white rounded-lg">
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-6 space-y-6">
            {/* Profile Info */}
            <form onSubmit={handleSaveProfile} className="space-y-4">
              <h3 className="text-xs font-semibold text-slate-400 uppercase tracking-wider flex items-center gap-2">
                <User className="w-4 h-4 text-yellow-400" />
                Profile Details
              </h3>

              <div className="flex items-center gap-4">
                <div className="w-16 h-16 rounded-2xl bg-yellow-500 flex items-center justify-center font-bold text-xl text-white overflow-hidden shadow-lg shadow-yellow-500/20">
                  {user?.profile?.avatarUrl ? (
                    <img src={user.profile.avatarUrl} alt="" className="w-full h-full object-cover" />
                  ) : (
                    user?.profile?.displayName?.[0] || 'U'
                  )}
                </div>
                <div>
                  <h4 className="font-bold text-white">{user?.profile?.displayName}</h4>
                  <p className="text-xs text-slate-400">@{user?.profile?.username}</p>
                  <p className="text-xs text-yellow-400 font-mono mt-0.5">{user?.phoneNumber}</p>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">Display Name</label>
                <input
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-800 rounded-xl text-sm text-white focus:outline-none focus:ring-1 focus:ring-yellow-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">About / Bio</label>
                <input
                  type="text"
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-800 rounded-xl text-sm text-white focus:outline-none focus:ring-1 focus:ring-yellow-500"
                />
              </div>

              <button
                type="submit"
                disabled={saving}
                className="py-2.5 px-4 bg-slate-800 hover:bg-slate-700 text-white rounded-xl text-xs font-semibold transition-all"
              >
                {saving ? 'Saving...' : 'Save Profile Changes'}
              </button>
            </form>

            {/* Privacy & Limits */}
            <div className="pt-4 border-t border-slate-800 space-y-3">
              <h3 className="text-xs font-semibold text-slate-400 uppercase tracking-wider flex items-center gap-2">
                <Shield className="w-4 h-4 text-yellow-400" />
                Privacy & Friend Capacity
              </h3>
              <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 flex justify-between items-center">
                <div>
                  <span className="text-sm font-semibold text-white block">Maximum Friends Limit</span>
                  <span className="text-xs text-slate-400">
                    Mandatory capacity: You have {user?.friendCount || 0} of {MAX_FRIENDS_LIMIT} allowed friends.
                  </span>
                </div>
                <span className="text-xs font-bold text-yellow-400 px-2 py-1 bg-yellow-500/10 rounded-lg">
                  {user?.friendCount || 0} / {MAX_FRIENDS_LIMIT}
                </span>
              </div>
            </div>

            {/* Logout */}
            <div className="pt-4 border-t border-slate-800 flex justify-between items-center">
              <div>
                <span className="text-sm font-medium text-white block">Log Out</span>
                <span className="text-xs text-slate-400">End your active session on this device</span>
              </div>
              <button
                onClick={logout}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-xl text-xs font-semibold flex items-center gap-2"
              >
                <LogOut className="w-4 h-4" />
                Log Out
              </button>
            </div>

            {/* MASTER PERMANENT ACCOUNT DELETION BUTTON */}
            <div className="pt-6 border-t border-rose-500/20 bg-rose-950/20 -mx-6 -mb-6 p-6">
              <div className="flex items-start gap-3">
                <div className="p-2.5 bg-rose-600/20 text-rose-400 rounded-xl shrink-0 mt-0.5">
                  <AlertOctagon className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="text-sm font-bold text-white">Permanently Delete Account</h4>
                  <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                    Completely and irreversibly erases all personal data, chats, friendships, call history,
                    media files, and sessions. Zero data is recoverable from our side.
                  </p>
                  <button
                    onClick={() => setShowDeleteModal(true)}
                    className="mt-4 px-4 py-2.5 bg-rose-600 hover:bg-rose-500 text-white rounded-xl text-xs font-bold flex items-center gap-2 transition-all shadow-lg shadow-rose-600/30"
                  >
                    <Trash2 className="w-4 h-4" />
                    Permanently Delete My Account
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* MASTER ACCOUNT DELETION CONFIRMATION MODAL */}
      {showDeleteModal && (
        <div className="fixed inset-0 bg-black/90 backdrop-blur-md z-[60] flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-rose-500/40 rounded-3xl w-full max-w-md shadow-2xl overflow-hidden p-6 text-center">
            <div className="w-16 h-16 rounded-full bg-rose-600/20 text-rose-500 flex items-center justify-center mx-auto mb-4 ring-4 ring-rose-500/30">
              <AlertOctagon className="w-8 h-8" />
            </div>

            <h3 className="text-xl font-bold text-white mb-2">Permanent Account Deletion</h3>

            {deletionError && (
              <div className="mb-4 p-3 bg-rose-500/20 border border-rose-500/40 text-rose-300 text-xs rounded-xl">
                {deletionError}
              </div>
            )}

            {deletionStep === 'WARNING' ? (
              <div className="space-y-4 text-left">
                <div className="p-4 bg-slate-950 border border-slate-800 rounded-2xl space-y-2 text-xs text-slate-300">
                  <p className="font-bold text-rose-400">⚠️ This action CANNOT be undone!</p>
                  <ul className="list-disc pl-4 space-y-1 text-slate-400">
                    <li>All your messages & attachments will be hard-deleted.</li>
                    <li>Your friend list will be completely wiped.</li>
                    <li>All group memberships will be terminated.</li>
                    <li>Your profile and phone number registration will be expunged.</li>
                    <li>Our team cannot restore or recover any data.</li>
                  </ul>
                </div>

                <div className="flex gap-3">
                  <button
                    type="button"
                    onClick={() => setShowDeleteModal(false)}
                    className="flex-1 py-3 bg-slate-800 text-slate-300 rounded-xl font-semibold text-xs hover:bg-slate-700"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={deletionLoading}
                    onClick={handleRequestDeletionOtp}
                    className="flex-1 py-3 bg-rose-600 hover:bg-rose-500 text-white rounded-xl font-bold text-xs transition-all shadow-lg shadow-rose-600/30"
                  >
                    {deletionLoading ? 'Sending Code...' : 'Proceed to OTP Verification'}
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleConfirmMasterDeletion} className="space-y-4 text-left">
                <p className="text-xs text-slate-400">
                  Enter the 6-digit verification code sent to your phone number <strong>{user?.phoneNumber}</strong> and type the confirmation phrase.
                </p>

                {devOtp && (
                  <div className="p-2 bg-yellow-500/10 border border-yellow-500/20 rounded-lg text-yellow-400 text-xs flex justify-between items-center">
                    <span>Dev OTP: <strong>{devOtp}</strong></span>
                    <button
                      type="button"
                      onClick={() => setDeletionOtp(devOtp)}
                      className="px-2 py-0.5 bg-yellow-500 text-slate-950 font-bold rounded text-[10px]"
                    >
                      Fill
                    </button>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-semibold text-slate-400 mb-1">
                    6-Digit Verification Code
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={6}
                    value={deletionOtp}
                    onChange={(e) => setDeletionOtp(e.target.value)}
                    placeholder="123456"
                    className="w-full px-3 py-2.5 bg-slate-950 border border-slate-800 rounded-xl text-center text-white tracking-widest font-mono font-bold focus:outline-none focus:ring-1 focus:ring-rose-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-400 mb-1">
                    Type exact confirmation phrase:
                  </label>
                  <p className="text-[11px] font-mono text-rose-400 bg-slate-950 p-2 rounded-lg border border-slate-800 mb-2 select-all">
                    {ACCOUNT_DELETION_CONFIRM_PHRASE}
                  </p>
                  <input
                    type="text"
                    required
                    value={confirmationPhrase}
                    onChange={(e) => setConfirmationPhrase(e.target.value)}
                    placeholder={ACCOUNT_DELETION_CONFIRM_PHRASE}
                    className="w-full px-3 py-2.5 bg-slate-950 border border-slate-800 rounded-xl text-white text-xs font-mono focus:outline-none focus:ring-1 focus:ring-rose-500"
                  />
                </div>

                <div className="flex gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      setDeletionStep('WARNING');
                      setShowDeleteModal(false);
                    }}
                    className="flex-1 py-3 bg-slate-800 text-slate-300 rounded-xl font-semibold text-xs hover:bg-slate-700"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={
                      deletionLoading ||
                      deletionOtp.length !== 6 ||
                      confirmationPhrase !== ACCOUNT_DELETION_CONFIRM_PHRASE
                    }
                    className="flex-1 py-3 bg-rose-600 hover:bg-rose-500 text-white rounded-xl font-bold text-xs transition-all shadow-lg shadow-rose-600/30 disabled:opacity-40"
                  >
                    {deletionLoading ? 'Destroying Data...' : 'Confirm Permanent Deletion'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </>
  );
};

