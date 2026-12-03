import React, { useState, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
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
  Palette,
  Moon,
  Sun,
  Monitor,
} from 'lucide-react';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({ isOpen, onClose }) => {
  const { user, api, logout, updateProfile } = useAuth();
  const {
    themeMode,
    resolvedThemeMode,
    primaryColor,
    colorOptions,
    savingAppearance,
    setThemeMode,
    setPrimaryColor,
  } = useTheme();
  const [displayName, setDisplayName] = useState(user?.profile?.displayName || '');
  const [bio, setBio] = useState(user?.profile?.bio || '');
  const [saving, setSaving] = useState(false);
  const [appearanceSaved, setAppearanceSaved] = useState(false);
  const [appearanceError, setAppearanceError] = useState<string | null>(null);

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
      setDisplayName(user?.profile?.displayName || '');
      setBio(user?.profile?.bio || '');
      api.getMyDevices().then((res) => {
        if (res.success && res.data) setDevices(res.data);
      }).catch(() => {});
    }
  }, [isOpen, user?.profile?.displayName, user?.profile?.bio]);

  const handleAppearanceChange = async (action: () => Promise<void>) => {
    setAppearanceError(null);
    setAppearanceSaved(false);
    try {
      await action();
      setAppearanceSaved(true);
      setTimeout(() => setAppearanceSaved(false), 1800);
    } catch (err: any) {
      setAppearanceError(err?.message || 'Failed to save appearance preference');
    }
  };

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
      <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4 select-none">
        <div className="bg-wa-bg-header border border-wa-border rounded-2xl w-full max-w-lg shadow-2xl overflow-hidden flex flex-col max-h-[85vh]">
          {/* WhatsApp Settings Header */}
          <div className="p-4 border-b border-wa-border flex items-center justify-between bg-wa-bg-header">
            <h2 className="text-lg font-medium text-wa-text-primary flex items-center gap-2">
              <Settings className="w-5 h-5 text-wa-green" />
              Settings
            </h2>
            <button onClick={onClose} className="p-1.5 text-wa-text-secondary hover:text-wa-text-primary rounded-lg transition-colors">
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-6 space-y-6 bg-wa-bg-panel">
            {/* Appearance / Theme & Primary Color */}
            <div className="space-y-4 pb-5 border-b border-wa-border">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-wa-text-secondary uppercase tracking-wider flex items-center gap-2">
                  <Palette className="w-4 h-4 text-wa-green" />
                  Appearance
                </h3>
                {(savingAppearance || appearanceSaved) && (
                  <span className="text-[11px] font-medium text-wa-green flex items-center gap-1">
                    {savingAppearance ? (
                      'Saving...'
                    ) : (
                      <>
                        <Check className="w-3.5 h-3.5" /> Saved
                      </>
                    )}
                  </span>
                )}
              </div>

              {appearanceError && (
                <p className="text-xs text-rose-500">{appearanceError}</p>
              )}

              {/* Theme Mode Toggle (System / Dark / Light) */}
              <div className="grid grid-cols-3 gap-2.5">
                <button
                  type="button"
                  onClick={() => handleAppearanceChange(() => setThemeMode('SYSTEM'))}
                  className={`flex items-center gap-2.5 p-2.5 rounded-xl border text-left transition-all ${
                    themeMode === 'SYSTEM'
                      ? 'border-wa-green bg-wa-green/10 ring-1 ring-wa-green'
                      : 'border-wa-border bg-wa-bg-header hover:bg-wa-bg-active'
                  }`}
                >
                  <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-[#111b21] via-[#111b21] to-[#efeae2] border border-wa-border flex items-center justify-center text-white shrink-0">
                    <Monitor className="w-4 h-4 drop-shadow" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-semibold text-wa-text-primary">System</p>
                    <p className="text-[10px] text-wa-text-secondary truncate">
                      Auto ({resolvedThemeMode === 'LIGHT' ? 'Light' : 'Dark'})
                    </p>
                  </div>
                  {themeMode === 'SYSTEM' && <Check className="w-3.5 h-3.5 text-wa-green shrink-0" />}
                </button>

                <button
                  type="button"
                  onClick={() => handleAppearanceChange(() => setThemeMode('DARK'))}
                  className={`flex items-center gap-2.5 p-2.5 rounded-xl border text-left transition-all ${
                    themeMode === 'DARK'
                      ? 'border-wa-green bg-wa-green/10 ring-1 ring-wa-green'
                      : 'border-wa-border bg-wa-bg-header hover:bg-wa-bg-active'
                  }`}
                >
                  <div className="w-8 h-8 rounded-lg bg-[#111b21] border border-[#222e35] flex items-center justify-center text-[#e9edef] shrink-0">
                    <Moon className="w-4 h-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-semibold text-wa-text-primary">Dark</p>
                    <p className="text-[10px] text-wa-text-secondary truncate">Night theme</p>
                  </div>
                  {themeMode === 'DARK' && <Check className="w-3.5 h-3.5 text-wa-green shrink-0" />}
                </button>

                <button
                  type="button"
                  onClick={() => handleAppearanceChange(() => setThemeMode('LIGHT'))}
                  className={`flex items-center gap-2.5 p-2.5 rounded-xl border text-left transition-all ${
                    themeMode === 'LIGHT'
                      ? 'border-wa-green bg-wa-green/10 ring-1 ring-wa-green'
                      : 'border-wa-border bg-wa-bg-header hover:bg-wa-bg-active'
                  }`}
                >
                  <div className="w-8 h-8 rounded-lg bg-[#efeae2] border border-[#d1d7db] flex items-center justify-center text-[#111b21] shrink-0">
                    <Sun className="w-4 h-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-semibold text-wa-text-primary">Light</p>
                    <p className="text-[10px] text-wa-text-secondary truncate">Daylight theme</p>
                  </div>
                  {themeMode === 'LIGHT' && <Check className="w-3.5 h-3.5 text-wa-green shrink-0" />}
                </button>
              </div>

              {/* Primary Accent Color Picker */}
              <div>
                <label className="block text-xs font-medium text-wa-text-secondary mb-2">
                  Primary Accent Color
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {colorOptions.map((opt) => {
                    const selected = primaryColor === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => handleAppearanceChange(() => setPrimaryColor(opt.id))}
                        className={`flex items-center gap-2 px-2.5 py-2 rounded-xl border text-left transition-all ${
                          selected
                            ? 'border-wa-green bg-wa-green/10 ring-1 ring-wa-green'
                            : 'border-wa-border bg-wa-bg-header hover:bg-wa-bg-active'
                        }`}
                      >
                        <span
                          className="w-5 h-5 rounded-full shrink-0 flex items-center justify-center text-white shadow-sm"
                          style={{ backgroundColor: opt.primary }}
                        >
                          {selected && <Check className="w-3 h-3 stroke-[3]" />}
                        </span>
                        <span className="text-[11px] font-medium text-wa-text-primary truncate">
                          {opt.label}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Profile Info */}
            <form onSubmit={handleSaveProfile} className="space-y-4">
              <h3 className="text-xs font-semibold text-wa-text-secondary uppercase tracking-wider flex items-center gap-2">
                <User className="w-4 h-4 text-wa-green" />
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
                  <h4 className="font-medium text-wa-text-primary">{user?.profile?.displayName}</h4>
                  <p className="text-xs text-wa-text-secondary">@{user?.profile?.username}</p>
                  <p className="text-xs text-wa-green font-mono mt-0.5">{user?.phoneNumber}</p>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-wa-text-secondary mb-1">Your Name</label>
                <input
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-wa-bg-header border border-wa-border rounded-lg text-sm text-wa-text-primary focus:outline-none focus:border-wa-green"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-wa-text-secondary mb-1">About</label>
                <input
                  type="text"
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-wa-bg-header border border-wa-border rounded-lg text-sm text-wa-text-primary focus:outline-none focus:border-wa-green"
                />
              </div>

              <button
                type="submit"
                disabled={saving}
                className="py-2.5 px-4 bg-wa-green hover:bg-wa-green-dark text-white rounded-lg text-xs font-medium transition-all"
              >
                {saving ? 'Saving...' : 'Save Profile Changes'}
              </button>
            </form>

            {/* Privacy & Limits */}
            <div className="pt-4 border-t border-wa-border space-y-3">
              <h3 className="text-xs font-semibold text-wa-text-secondary uppercase tracking-wider flex items-center gap-2">
                <Shield className="w-4 h-4 text-wa-green" />
                Privacy & Friends Capacity
              </h3>
              <div className="bg-wa-bg-header p-4 rounded-xl border border-wa-border flex justify-between items-center">
                <div>
                  <span className="text-sm font-medium text-wa-text-primary block">Maximum Friends Limit</span>
                  <span className="text-xs text-wa-text-secondary">
                    Capacity: {user?.friendCount || 0} of {MAX_FRIENDS_LIMIT} allowed friends.
                  </span>
                </div>
                <span className="text-xs font-semibold text-wa-green px-2.5 py-1 bg-wa-green/15 rounded-lg">
                  {user?.friendCount || 0} / {MAX_FRIENDS_LIMIT}
                </span>
              </div>
            </div>

            {/* Linked E2EE Devices */}
            <div className="pt-4 border-t border-wa-border space-y-3">
              <h3 className="text-xs font-semibold text-wa-text-secondary uppercase tracking-wider flex items-center gap-2">
                <Laptop className="w-4 h-4 text-wa-green" />
                E2EE Linked Devices
              </h3>
              <div className="space-y-2">
                {devices.length === 0 ? (
                  <p className="text-xs text-wa-text-secondary">No E2EE devices registered yet.</p>
                ) : (
                  devices.map((dev) => (
                    <div
                      key={dev.id}
                      className="bg-wa-bg-header px-3.5 py-2.5 rounded-xl border border-wa-border flex items-center justify-between text-xs"
                    >
                      <div>
                        <p className="text-wa-text-primary font-medium">
                          {dev.deviceName} ({dev.platform})
                        </p>
                        <p className="text-wa-text-secondary font-mono text-[10px]">
                          {dev.deviceId} • {dev.availablePreKeysCount ?? 0} OTKs
                        </p>
                      </div>
                      {dev.isRevoked ? (
                        <span className="text-[10px] text-rose-400 font-medium">Revoked</span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleRevokeDevice(dev.deviceId)}
                          className="px-2.5 py-1 rounded bg-rose-600/20 text-rose-500 hover:bg-rose-600/30 text-[11px]"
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
            <div className="pt-4 border-t border-wa-border flex justify-between items-center">
              <div>
                <span className="text-sm font-medium text-wa-text-primary block">Log out</span>
                <span className="text-xs text-wa-text-secondary">End your session on this browser</span>
              </div>
              <button
                onClick={logout}
                className="px-4 py-2 bg-wa-bg-header hover:bg-wa-bg-active text-wa-text-primary border border-wa-border rounded-lg text-xs font-medium flex items-center gap-2 transition-colors"
              >
                <LogOut className="w-4 h-4" />
                Log out
              </button>
            </div>

            {/* MASTER PERMANENT ACCOUNT DELETION BUTTON */}
            <div className="pt-6 border-t border-rose-500/20 bg-rose-500/10 -mx-6 -mb-6 p-6">
              <div className="flex items-start gap-3">
                <div className="p-2.5 bg-rose-600/20 text-rose-500 rounded-lg shrink-0 mt-0.5">
                  <AlertOctagon className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="text-sm font-medium text-wa-text-primary">Delete account</h4>
                  <p className="text-xs text-wa-text-secondary mt-1 leading-relaxed">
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
        <div className="fixed inset-0 bg-black/80 backdrop-blur-md z-[60] flex items-center justify-center p-4 select-none">
          <div className="bg-wa-bg-header border border-rose-500/40 rounded-2xl w-full max-w-md shadow-2xl overflow-hidden p-6 text-center">
            <div className="w-16 h-16 rounded-full bg-rose-600/20 text-rose-500 flex items-center justify-center mx-auto mb-4 ring-4 ring-rose-500/30">
              <AlertOctagon className="w-8 h-8" />
            </div>

            <h3 className="text-xl font-medium text-wa-text-primary mb-2">Permanent Account Deletion</h3>

            {deletionError && (
              <div className="mb-4 p-3 bg-rose-500/20 border border-rose-500/40 text-rose-500 text-xs rounded-lg">
                {deletionError}
              </div>
            )}

            {deletionStep === 'WARNING' ? (
              <div className="space-y-4 text-left">
                <div className="p-4 bg-wa-bg-panel border border-wa-border rounded-xl space-y-2 text-xs text-wa-text-primary">
                  <p className="font-semibold text-rose-500">⚠️ This action CANNOT be undone!</p>
                  <ul className="list-disc pl-4 space-y-1 text-wa-text-secondary">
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
                    className="flex-1 py-2.5 bg-wa-bg-active text-wa-text-primary rounded-lg font-medium text-xs hover:opacity-90 transition-colors"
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
                <p className="text-xs text-wa-text-secondary">
                  Enter the 6-digit verification code sent to your phone number <strong>{user?.phoneNumber}</strong> and type the confirmation phrase.
                </p>

                {devOtp && (
                  <div className="p-2 bg-wa-green/10 border border-wa-green/20 rounded-lg text-wa-green text-xs flex justify-between items-center">
                    <span>Dev OTP: <strong>{devOtp}</strong></span>
                    <button
                      type="button"
                      onClick={() => setDeletionOtp(devOtp)}
                      className="px-2 py-0.5 bg-wa-green text-white font-medium rounded text-[10px]"
                    >
                      Fill
                    </button>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-medium text-wa-text-secondary mb-1">
                    6-Digit Verification Code
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={6}
                    value={deletionOtp}
                    onChange={(e) => setDeletionOtp(e.target.value)}
                    placeholder="123456"
                    className="w-full px-3 py-2.5 bg-wa-bg-panel border border-wa-border rounded-lg text-center text-wa-text-primary tracking-widest font-mono font-bold focus:outline-none focus:border-rose-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-wa-text-secondary mb-1">
                    Type exact confirmation phrase:
                  </label>
                  <p className="text-[11px] font-mono text-rose-500 bg-wa-bg-panel p-2 rounded-lg border border-wa-border mb-2 select-all">
                    {ACCOUNT_DELETION_CONFIRM_PHRASE}
                  </p>
                  <input
                    type="text"
                    required
                    value={confirmationPhrase}
                    onChange={(e) => setConfirmationPhrase(e.target.value)}
                    placeholder={ACCOUNT_DELETION_CONFIRM_PHRASE}
                    className="w-full px-3 py-2.5 bg-wa-bg-panel border border-wa-border rounded-lg text-wa-text-primary text-xs font-mono focus:outline-none focus:border-rose-500"
                  />
                </div>

                <div className="flex gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      setDeletionStep('WARNING');
                      setShowDeleteModal(false);
                    }}
                    className="flex-1 py-2.5 bg-wa-bg-active text-wa-text-primary rounded-lg font-medium text-xs hover:opacity-90 transition-colors"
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
