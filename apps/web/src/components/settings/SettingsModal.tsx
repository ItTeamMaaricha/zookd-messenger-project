import React, { useState, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import {
  ACCOUNT_DELETION_CONFIRM_PHRASE,
  MAX_FRIENDS_LIMIT,
  UserDevice,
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
  Laptop,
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
  const [devices, setDevices] = useState<UserDevice[]>([]);

  useEffect(() => {
    if (isOpen) {
      api.getMyDevices().then((res) => {
        if (res.success && res.data) setDevices(res.data);
      }).catch(() => {});
    }
  }, [isOpen]);

  const handleRevokeDevice = async (deviceId: string) => {
    try {
      await api.revokeDevice(deviceId);
      setDevices((prev) => prev.map((d) => (d.deviceId === deviceId ? { ...d, isRevoked: true } : d)));
    } catch (err: any) {
      alert(err.message || 'Failed to revoke device');
    }
  };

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
      <div className="fixed inset-0 bg-black/70 backdrop-blur-sm z-50 flex items-center justify-center p-4 select-none">
        <div className="bg-[#202c33] border border-[#222e35] rounded-2xl w-full max-w-lg shadow-2xl overflow-hidden flex flex-col max-h-[85vh]">
          {/* WhatsApp Settings Header */}
          <div className="p-4 border-b border-[#222e35] flex items-center justify-between bg-[#202c33]">
            <h2 className="text-lg font-medium text-[#e9edef] flex items-center gap-2">
              <Settings className="w-5 h-5 text-[#00a884]" />
              Settings
            </h2>
            <button onClick={onClose} className="p-1.5 text-[#8696a0] hover:text-[#e9edef] rounded-lg transition-colors">
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-6 space-y-6 bg-[#111b21]">
            {/* Profile Info */}
            <form onSubmit={handleSaveProfile} className="space-y-4">
              <h3 className="text-xs font-semibold text-[#8696a0] uppercase tracking-wider flex items-center gap-2">
                <User className="w-4 h-4 text-[#00a884]" />
                Profile
              </h3>

              <div className="flex items-center gap-4">
                <div className="w-16 h-16 rounded-full bg-[#6b7c85] flex items-center justify-center font-medium text-2xl text-white overflow-hidden shadow-md">
                  {user?.profile?.avatarUrl ? (
                    <img src={user.profile.avatarUrl} alt="" className="w-full h-full object-cover" />
                  ) : (
                    user?.profile?.displayName?.[0]?.toUpperCase() || 'U'
                  )}
                </div>
                <div>
                  <h4 className="font-medium text-[#e9edef]">{user?.profile?.displayName}</h4>
                  <p className="text-xs text-[#8696a0]">@{user?.profile?.username}</p>
                  <p className="text-xs text-[#00a884] font-mono mt-0.5">{user?.phoneNumber}</p>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#8696a0] mb-1">Your Name</label>
                <input
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-[#202c33] border border-[#222e35] rounded-lg text-sm text-[#e9edef] focus:outline-none focus:border-[#00a884]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#8696a0] mb-1">About</label>
                <input
                  type="text"
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-[#202c33] border border-[#222e35] rounded-lg text-sm text-[#e9edef] focus:outline-none focus:border-[#00a884]"
                />
              </div>

              <button
                type="submit"
                disabled={saving}
                className="py-2.5 px-4 bg-[#00a884] hover:bg-[#02906f] text-white rounded-lg text-xs font-medium transition-all"
              >
                {saving ? 'Saving...' : 'Save Profile Changes'}
              </button>
            </form>

            {/* Privacy & Limits */}
            <div className="pt-4 border-t border-[#222e35] space-y-3">
              <h3 className="text-xs font-semibold text-[#8696a0] uppercase tracking-wider flex items-center gap-2">
                <Shield className="w-4 h-4 text-[#00a884]" />
                Privacy & Friends Capacity
              </h3>
              <div className="bg-[#202c33] p-4 rounded-xl border border-[#222e35] flex justify-between items-center">
                <div>
                  <span className="text-sm font-medium text-[#e9edef] block">Maximum Friends Limit</span>
                  <span className="text-xs text-[#8696a0]">
                    Capacity: {user?.friendCount || 0} of {MAX_FRIENDS_LIMIT} allowed friends.
                  </span>
                </div>
                <span className="text-xs font-semibold text-[#00a884] px-2.5 py-1 bg-[#00a884]/15 rounded-lg">
                  {user?.friendCount || 0} / {MAX_FRIENDS_LIMIT}
                </span>
              </div>
            </div>

            {/* Linked E2EE Devices */}
            <div className="pt-4 border-t border-[#222e35] space-y-3">
              <h3 className="text-xs font-semibold text-[#8696a0] uppercase tracking-wider flex items-center gap-2">
                <Laptop className="w-4 h-4 text-[#00a884]" />
                E2EE Linked Devices
              </h3>
              <div className="space-y-2">
                {devices.length === 0 ? (
                  <p className="text-xs text-[#8696a0]">No E2EE devices registered yet.</p>
                ) : (
                  devices.map((dev) => (
                    <div
                      key={dev.id}
                      className="bg-[#202c33] px-3.5 py-2.5 rounded-xl border border-[#222e35] flex items-center justify-between text-xs"
                    >
                      <div>
                        <p className="text-[#e9edef] font-medium">
                          {dev.deviceName} ({dev.platform})
                        </p>
                        <p className="text-[#8696a0] font-mono text-[10px]">
                          {dev.deviceId} • {dev.availablePreKeysCount ?? 0} OTKs
                        </p>
                      </div>
                      {dev.isRevoked ? (
                        <span className="text-[10px] text-rose-400 font-medium">Revoked</span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleRevokeDevice(dev.deviceId)}
                          className="px-2.5 py-1 rounded bg-rose-600/20 text-rose-400 hover:bg-rose-600/30 text-[11px]"
                        >
                          Revoke
                        </button>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Logout */}
            <div className="pt-4 border-t border-[#222e35] flex justify-between items-center">
              <div>
                <span className="text-sm font-medium text-[#e9edef] block">Log out</span>
                <span className="text-xs text-[#8696a0]">End your session on this browser</span>
              </div>
              <button
                onClick={logout}
                className="px-4 py-2 bg-[#202c33] hover:bg-[#2a3942] text-[#e9edef] border border-[#222e35] rounded-lg text-xs font-medium flex items-center gap-2 transition-colors"
              >
                <LogOut className="w-4 h-4" />
                Log out
              </button>
            </div>

            {/* MASTER PERMANENT ACCOUNT DELETION BUTTON */}
            <div className="pt-6 border-t border-rose-500/20 bg-rose-950/20 -mx-6 -mb-6 p-6">
              <div className="flex items-start gap-3">
                <div className="p-2.5 bg-rose-600/20 text-rose-400 rounded-lg shrink-0 mt-0.5">
                  <AlertOctagon className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="text-sm font-medium text-[#e9edef]">Delete account</h4>
                  <p className="text-xs text-[#8696a0] mt-1 leading-relaxed">
                    Completely and irreversibly erases all personal data, chats, friendships, call history,
                    media files, and sessions.
                  </p>
                  <button
                    onClick={() => setShowDeleteModal(true)}
                    className="mt-4 px-4 py-2.5 bg-rose-600 hover:bg-rose-500 text-white rounded-lg text-xs font-medium flex items-center gap-2 transition-all shadow-lg shadow-rose-600/30"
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
        <div className="fixed inset-0 bg-black/90 backdrop-blur-md z-[60] flex items-center justify-center p-4 select-none">
          <div className="bg-[#202c33] border border-rose-500/40 rounded-2xl w-full max-w-md shadow-2xl overflow-hidden p-6 text-center">
            <div className="w-16 h-16 rounded-full bg-rose-600/20 text-rose-500 flex items-center justify-center mx-auto mb-4 ring-4 ring-rose-500/30">
              <AlertOctagon className="w-8 h-8" />
            </div>

            <h3 className="text-xl font-medium text-[#e9edef] mb-2">Permanent Account Deletion</h3>

            {deletionError && (
              <div className="mb-4 p-3 bg-rose-500/20 border border-rose-500/40 text-rose-300 text-xs rounded-lg">
                {deletionError}
              </div>
            )}

            {deletionStep === 'WARNING' ? (
              <div className="space-y-4 text-left">
                <div className="p-4 bg-[#111b21] border border-[#222e35] rounded-xl space-y-2 text-xs text-[#e9edef]">
                  <p className="font-semibold text-rose-400">⚠️ This action CANNOT be undone!</p>
                  <ul className="list-disc pl-4 space-y-1 text-[#8696a0]">
                    <li>All your messages & attachments will be hard-deleted.</li>
                    <li>Your friend list will be completely wiped.</li>
                    <li>All group memberships will be terminated.</li>
                    <li>Your profile and phone number registration will be expunged.</li>
                  </ul>
                </div>

                <div className="flex gap-3">
                  <button
                    type="button"
                    onClick={() => setShowDeleteModal(false)}
                    className="flex-1 py-2.5 bg-[#2a3942] text-[#e9edef] rounded-lg font-medium text-xs hover:bg-[#374248] transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={deletionLoading}
                    onClick={handleRequestDeletionOtp}
                    className="flex-1 py-2.5 bg-rose-600 hover:bg-rose-500 text-white rounded-lg font-medium text-xs transition-all shadow-lg shadow-rose-600/30"
                  >
                    {deletionLoading ? 'Sending Code...' : 'Proceed to OTP'}
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleConfirmMasterDeletion} className="space-y-4 text-left">
                <p className="text-xs text-[#8696a0]">
                  Enter the 6-digit verification code sent to your phone number <strong>{user?.phoneNumber}</strong> and type the confirmation phrase.
                </p>

                {devOtp && (
                  <div className="p-2 bg-[#00a884]/10 border border-[#00a884]/20 rounded-lg text-[#00a884] text-xs flex justify-between items-center">
                    <span>Dev OTP: <strong>{devOtp}</strong></span>
                    <button
                      type="button"
                      onClick={() => setDeletionOtp(devOtp)}
                      className="px-2 py-0.5 bg-[#00a884] text-white font-medium rounded text-[10px]"
                    >
                      Fill
                    </button>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-medium text-[#8696a0] mb-1">
                    6-Digit Verification Code
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={6}
                    value={deletionOtp}
                    onChange={(e) => setDeletionOtp(e.target.value)}
                    placeholder="123456"
                    className="w-full px-3 py-2.5 bg-[#111b21] border border-[#222e35] rounded-lg text-center text-[#e9edef] tracking-widest font-mono font-bold focus:outline-none focus:border-rose-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#8696a0] mb-1">
                    Type exact confirmation phrase:
                  </label>
                  <p className="text-[11px] font-mono text-rose-400 bg-[#111b21] p-2 rounded-lg border border-[#222e35] mb-2 select-all">
                    {ACCOUNT_DELETION_CONFIRM_PHRASE}
                  </p>
                  <input
                    type="text"
                    required
                    value={confirmationPhrase}
                    onChange={(e) => setConfirmationPhrase(e.target.value)}
                    placeholder={ACCOUNT_DELETION_CONFIRM_PHRASE}
                    className="w-full px-3 py-2.5 bg-[#111b21] border border-[#222e35] rounded-lg text-[#e9edef] text-xs font-mono focus:outline-none focus:border-rose-500"
                  />
                </div>

                <div className="flex gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      setDeletionStep('WARNING');
                      setShowDeleteModal(false);
                    }}
                    className="flex-1 py-2.5 bg-[#2a3942] text-[#e9edef] rounded-lg font-medium text-xs hover:bg-[#374248] transition-colors"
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
                    className="flex-1 py-2.5 bg-rose-600 hover:bg-rose-500 text-white rounded-lg font-medium text-xs transition-all shadow-lg shadow-rose-600/30 disabled:opacity-40"
                  >
                    {deletionLoading ? 'Destroying Data...' : 'Confirm Deletion'}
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
