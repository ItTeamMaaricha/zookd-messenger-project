import React, { useState, useEffect, useRef } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { useNotifications } from '../../context/NotificationContext';
import { useSocket } from '../../context/SocketContext';
import {
  ACCOUNT_DELETION_CONFIRM_PHRASE,
  CALL_SUBTITLE_LANGUAGES,
  CallSettings,
  LockScreenPrivacy,
  MAX_FRIENDS_LIMIT,
  NotificationCategory,
  SubtitleTextSize,
  UserDevice,
} from '@messenger/shared';

const USERNAME_PATTERN = /^[a-z0-9_]{3,30}$/;
import { AvatarCropModal } from './AvatarCropModal';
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
  ChevronRight,
  ArrowLeft,
  UserCog,
  Camera,
  Copy,
  Bell,
} from 'lucide-react';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

type SettingsPage = 'menu' | 'profile' | 'appearance' | 'privacy' | 'notifications' | 'devices' | 'account';

const PAGE_TITLES: Record<SettingsPage, string> = {
  menu: 'Settings',
  profile: 'Profile',
  appearance: 'Appearance',
  privacy: 'Privacy',
  notifications: 'Notifications',
  devices: 'Linked E2EE Devices',
  account: 'Account & Security',
};

export const SettingsModal: React.FC<SettingsModalProps> = ({ isOpen, onClose }) => {
  const { user, api, logout, updateProfile, refreshUser } = useAuth();
  const { refreshCallSettings } = useSocket();
  const {
    themeMode,
    resolvedThemeMode,
    primaryColor,
    colorOptions,
    savingAppearance,
    setThemeMode,
    setPrimaryColor,
  } = useTheme();
  const {
    preferences: notifPrefs,
    browserPermission,
    updatePreferences: updateNotifPreferences,
    requestBrowserPermission,
  } = useNotifications();

  const getNotifPref = (cat: NotificationCategory) =>
    notifPrefs.find((p) => p.category === cat) || {
      category: cat,
      enabled: true,
      soundEnabled: true,
      vibrationEnabled: true,
      showPreview: true,
      lockScreenPrivacy: 'SHOW_ALL' as LockScreenPrivacy,
    };
  const masterNotif = getNotifPref(NotificationCategory.ALL);
  const browserAllowed = browserPermission === 'granted' || browserPermission === 'unsupported';

  const [activePage, setActivePage] = useState<SettingsPage>('menu');
  const [displayName, setDisplayName] = useState(user?.profile?.displayName || '');
  const [username, setUsername] = useState(user?.profile?.username || '');
  const [bio, setBio] = useState(user?.profile?.bio || '');
  const [saving, setSaving] = useState(false);
  const [profileSaved, setProfileSaved] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [cropImageSrc, setCropImageSrc] = useState<string | null>(null);
  const [avatarUploading, setAvatarUploading] = useState(false);
  const [usernameStatus, setUsernameStatus] = useState<'idle' | 'checking' | 'available' | 'taken'>('idle');
  const [usernameMessage, setUsernameMessage] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [appearanceSaved, setAppearanceSaved] = useState(false);
  const [appearanceError, setAppearanceError] = useState<string | null>(null);

  // Privacy state
  const [lastSeenPrivacy, setLastSeenPrivacy] = useState<'EVERYONE' | 'FRIENDS_ONLY' | 'NOBODY'>(
    user?.profile?.lastSeenPrivacy || 'FRIENDS_ONLY'
  );
  const [phoneNumberPrivacy, setPhoneNumberPrivacy] = useState<'EVERYONE' | 'FRIENDS_ONLY' | 'NOBODY'>(
    user?.profile?.phoneNumberPrivacy || 'FRIENDS_ONLY'
  );
  const [userIdCopied, setUserIdCopied] = useState(false);
  const [isOnlineVisible, setIsOnlineVisible] = useState<boolean>(
    user?.profile?.isOnlineVisible ?? true
  );
  const [readReceiptsEnabled, setReadReceiptsEnabled] = useState<boolean>(
    user?.profile?.readReceiptsEnabled ?? true
  );
  const [callSettings, setCallSettings] = useState<CallSettings>({
    allowCallsFrom: 'FRIENDS_ONLY',
    allowGroupInvites: true,
    lowDataMode: false,
    subtitlesEnabled: false,
    spokenLanguage: 'en-US',
    subtitleLanguage: 'en',
    showOriginalSubtitles: true,
    subtitleTextSize: 'MEDIUM',
  });
  const [privacySaved, setPrivacySaved] = useState(false);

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
      setActivePage('menu');
      setProfileError(null);
      api
        .getMyDevices()
        .then((res) => {
          if (res.success && res.data) setDevices(res.data);
        })
        .catch(() => {});
    }
  }, [isOpen, api]);

  useEffect(() => {
    if (isOpen) {
      setDisplayName(user?.profile?.displayName || '');
      setUsername(user?.profile?.username || '');
      setBio(user?.profile?.bio || '');
      setLastSeenPrivacy(user?.profile?.lastSeenPrivacy || 'FRIENDS_ONLY');
      setPhoneNumberPrivacy(user?.profile?.phoneNumberPrivacy || 'FRIENDS_ONLY');
      setIsOnlineVisible(user?.profile?.isOnlineVisible ?? true);
      setReadReceiptsEnabled(user?.profile?.readReceiptsEnabled ?? true);
      api
        .getCallSettings()
        .then((res) => {
          if (res.success && res.data) {
            setCallSettings(res.data);
          }
        })
        .catch(() => {});
    }
  }, [
    isOpen,
    user?.profile?.displayName,
    user?.profile?.username,
    user?.profile?.bio,
    user?.profile?.lastSeenPrivacy,
    user?.profile?.phoneNumberPrivacy,
    user?.profile?.isOnlineVisible,
    user?.profile?.readReceiptsEnabled,
  ]);

  useEffect(() => {
    const normalized = username.trim().toLowerCase();
    const current = (user?.profile?.username || '').toLowerCase();
    if (!normalized || normalized === current) {
      setUsernameStatus('idle');
      setUsernameMessage(null);
      return;
    }
    if (!USERNAME_PATTERN.test(normalized)) {
      setUsernameStatus('taken');
      setUsernameMessage('Username must be 3-30 lowercase letters, numbers, or underscores.');
      return;
    }
    setUsernameStatus('checking');
    setUsernameMessage('Checking availability...');
    const timer = setTimeout(async () => {
      try {
        const res = await api.checkUsernameAvailability(normalized);
        if (res.success && res.data) {
          setUsernameStatus(res.data.available ? 'available' : 'taken');
          setUsernameMessage(res.data.available ? 'Username is available' : res.data.message || 'Username is already taken.');
        }
      } catch {
        setUsernameStatus('idle');
        setUsernameMessage(null);
      }
    }, 350);
    return () => clearTimeout(timer);
  }, [username, user?.profile?.username]);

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

  const handlePrivacyChange = async (patch: {
    lastSeenPrivacy?: 'EVERYONE' | 'FRIENDS_ONLY' | 'NOBODY';
    phoneNumberPrivacy?: 'EVERYONE' | 'FRIENDS_ONLY' | 'NOBODY';
    isOnlineVisible?: boolean;
    readReceiptsEnabled?: boolean;
  }) => {
    setPrivacySaved(false);
    try {
      await updateProfile(patch);
      setPrivacySaved(true);
      setTimeout(() => setPrivacySaved(false), 1800);
    } catch (err: any) {
      alert(err?.message || 'Failed to update privacy setting');
    }
  };

  const handleCallSettingsChange = async (patch: Partial<CallSettings>) => {
    const previous = callSettings;
    setCallSettings((prev) => ({ ...prev, ...patch }));
    setPrivacySaved(false);
    try {
      const res = await api.updateCallSettings(patch);
      if (res.success && res.data) {
        setCallSettings(res.data);
      }
      refreshCallSettings();
      setPrivacySaved(true);
      setTimeout(() => setPrivacySaved(false), 1800);
    } catch (err: any) {
      setCallSettings(previous);
      alert(err?.message || 'Failed to update calling settings');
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
    setProfileError(null);
    setProfileSaved(false);
    const trimmedName = displayName.trim();
    const normalizedUsername = username.trim().toLowerCase();
    if (!trimmedName) {
      setProfileError('Display name is required.');
      return;
    }
    if (!USERNAME_PATTERN.test(normalizedUsername)) {
      setProfileError('Username must be 3-30 alphanumeric characters or underscores.');
      return;
    }
    if (usernameStatus === 'taken') {
      setProfileError(usernameMessage || 'This username is already taken. Please choose another one.');
      return;
    }
    setSaving(true);
    try {
      await updateProfile({
        displayName: trimmedName,
        username: normalizedUsername,
        bio: bio.trim(),
      });
      setUsername(normalizedUsername);
      setUsernameStatus('idle');
      setUsernameMessage(null);
      setProfileSaved(true);
      setTimeout(() => setProfileSaved(false), 1800);
    } catch (err: any) {
      const msg = err?.message || 'Failed to update profile';
      setProfileError(msg);
      if (msg.toLowerCase().includes('taken')) {
        setUsernameStatus('taken');
        setUsernameMessage(msg);
      }
    } finally {
      setSaving(false);
    }
  };

  const handleAvatarFileSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setProfileError('Please select a valid image file.');
      return;
    }
    setProfileError(null);
    const objectUrl = URL.createObjectURL(file);
    setCropImageSrc(objectUrl);
  };

  const handleSaveCroppedAvatar = async (blob: Blob) => {
    setAvatarUploading(true);
    setProfileError(null);
    try {
      const formData = new FormData();
      formData.append('file', blob, `avatar_${Date.now()}.jpg`);

      const uploadRes = await api.uploadAvatar(formData);
      if (!uploadRes.success) {
        throw new Error(uploadRes.message || 'Avatar upload failed');
      }
      await refreshUser();
      if (cropImageSrc) URL.revokeObjectURL(cropImageSrc);
      setCropImageSrc(null);
      setProfileSaved(true);
      setTimeout(() => setProfileSaved(false), 1800);
    } catch (err: any) {
      setProfileError(err?.message || 'Failed to update profile photo');
    } finally {
      setAvatarUploading(false);
    }
  };

  const handleRemoveAvatar = async () => {
    setAvatarUploading(true);
    setProfileError(null);
    try {
      const res = await api.removeAvatar();
      if (!res.success) {
        throw new Error(res.message || 'Failed to remove profile photo');
      }
      await refreshUser();
      setProfileSaved(true);
      setTimeout(() => setProfileSaved(false), 1800);
    } catch (err: any) {
      setProfileError(err?.message || 'Failed to remove profile photo');
    } finally {
      setAvatarUploading(false);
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

  const activeDevicesCount = devices.filter((d) => !d.isRevoked).length;
  const activeColorLabel = colorOptions.find((c) => c.id === primaryColor)?.label || primaryColor;

  const menuItems: Array<{
    id: Exclude<SettingsPage, 'menu'>;
    title: string;
    subtitle: string;
    icon: React.ReactNode;
    danger?: boolean;
  }> = [
    {
      id: 'profile',
      title: 'Profile',
      subtitle: 'Display name, about, username & phone number',
      icon: <User className="w-5 h-5 text-wa-green" />,
    },
    {
      id: 'appearance',
      title: 'Appearance',
      subtitle: `Theme (${themeMode.toLowerCase()}) • ${activeColorLabel}`,
      icon: <Palette className="w-5 h-5 text-wa-green" />,
    },
    {
      id: 'privacy',
      title: 'Privacy',
      subtitle: `Last seen, online status, read receipts • ${user?.friendCount || 0}/${user?.maxFriends ?? MAX_FRIENDS_LIMIT} friends`,
      icon: <Shield className="w-5 h-5 text-wa-green" />,
    },
    {
      id: 'notifications',
      title: 'Notifications',
      subtitle:
        browserPermission === 'denied'
          ? 'Browser notifications blocked by OS/browser'
          : masterNotif.enabled
            ? 'Calls, messages, groups & alerts active'
            : 'All notifications paused',
      icon: <Bell className="w-5 h-5 text-wa-green" />,
    },
    {
      id: 'devices',
      title: 'Linked E2EE Devices',
      subtitle: `${activeDevicesCount} active encrypted device${activeDevicesCount === 1 ? '' : 's'}`,
      icon: <Laptop className="w-5 h-5 text-wa-green" />,
    },
    {
      id: 'account',
      title: 'Account & Security',
      subtitle: 'Log out or permanently delete your account',
      icon: <UserCog className="w-5 h-5 text-rose-500" />,
      danger: true,
    },
  ];

  return (
    <>
      <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4 select-none">
        <div className="bg-wa-bg-header border border-wa-border rounded-2xl w-full max-w-lg overflow-hidden flex flex-col max-h-[85vh]">
          {/* Header with Back button when on a sub-page */}
          <div className="p-4 border-b border-wa-border flex items-center justify-between bg-wa-bg-header">
            <div className="flex items-center gap-2.5">
              {activePage !== 'menu' ? (
                <button
                  type="button"
                  onClick={() => setActivePage('menu')}
                  aria-label="Back to Settings"
                  className="p-1.5 -ml-1 text-wa-text-secondary hover:text-wa-text-primary hover:bg-wa-bg-active rounded-lg transition-colors"
                >
                  <ArrowLeft className="w-5 h-5" />
                </button>
              ) : (
                <Settings className="w-5 h-5 text-wa-green" />
              )}
              <h2 className="text-lg font-medium text-wa-text-primary">
                {PAGE_TITLES[activePage]}
              </h2>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Settings"
              className="p-1.5 text-wa-text-secondary hover:text-wa-text-primary rounded-lg transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-6 bg-wa-bg-panel">
            {/* MAIN SETTINGS MENU */}
            {activePage === 'menu' && (
              <div className="space-y-4">
                {/* Profile summary card -> Profile sub-page */}
                <button
                  type="button"
                  onClick={() => setActivePage('profile')}
                  className="w-full flex items-center gap-4 p-4 rounded-2xl bg-wa-bg-header border border-wa-border hover:bg-wa-bg-active transition-colors text-left"
                >
                  <div className="w-14 h-14 rounded-full bg-[#6b7c85] flex items-center justify-center font-medium text-xl text-white overflow-hidden border border-wa-border shrink-0">
                    {user?.profile?.avatarUrl ? (
                      <img
                        src={api.resolveMediaUrl(user.profile.avatarUrl)}
                        alt=""
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      user?.profile?.displayName?.[0]?.toUpperCase() || 'U'
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <h4 className="font-medium text-wa-text-primary truncate">
                      {user?.profile?.displayName || 'User'}
                    </h4>
                    <p className="text-xs text-wa-text-secondary truncate">
                      {user?.profile?.bio || `@${user?.profile?.username || ''}`}
                    </p>
                    <p className="text-xs text-wa-green font-mono mt-0.5">{user?.phoneNumber}</p>
                  </div>
                  <ChevronRight className="w-5 h-5 text-wa-text-secondary shrink-0" />
                </button>

                {/* Navigation Menu Buttons */}
                <div className="rounded-2xl bg-wa-bg-header border border-wa-border divide-y divide-wa-border overflow-hidden">
                  {menuItems.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setActivePage(item.id)}
                      className="w-full flex items-center gap-3.5 px-4 py-3.5 hover:bg-wa-bg-active transition-colors text-left"
                    >
                      <div
                        className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                          item.danger ? 'bg-rose-500/15' : 'bg-wa-green/15'
                        }`}
                      >
                        {item.icon}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-wa-text-primary">{item.title}</p>
                        <p className="text-xs text-wa-text-secondary truncate">{item.subtitle}</p>
                      </div>
                      <ChevronRight className="w-4 h-4 text-wa-text-secondary shrink-0" />
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* SUB-PAGE: PROFILE */}
            {activePage === 'profile' && (
              <form onSubmit={handleSaveProfile} className="space-y-4">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleAvatarFileSelected}
                  className="hidden"
                />

                <div className="flex items-center gap-4 p-4 rounded-xl bg-wa-bg-header border border-wa-border">
                  <div className="relative shrink-0">
                    <div className="w-18 h-18 w-[72px] h-[72px] rounded-full bg-[#6b7c85] flex items-center justify-center font-medium text-2xl text-white overflow-hidden border border-wa-border">
                      {user?.profile?.avatarUrl ? (
                        <img
                          src={api.resolveMediaUrl(user.profile.avatarUrl)}
                          alt=""
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        user?.profile?.displayName?.[0]?.toUpperCase() || 'U'
                      )}
                    </div>
                    <button
                      type="button"
                      disabled={avatarUploading}
                      onClick={() => fileInputRef.current?.click()}
                      title="Change profile photo"
                      className="absolute -bottom-1 -right-1 w-7 h-7 rounded-full bg-wa-green hover:bg-wa-green-dark text-white flex items-center justify-center shadow-md border-2 border-wa-bg-header"
                    >
                      <Camera className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="flex-1 min-w-0">
                    <h4 className="font-medium text-wa-text-primary truncate">{user?.profile?.displayName}</h4>
                    <p className="text-xs text-wa-text-secondary">@{user?.profile?.username}</p>
                    <p className="text-xs text-wa-green font-mono mt-0.5">{user?.phoneNumber}</p>
                    <div className="flex items-center gap-1.5 mt-1">
                      <span className="text-[10px] text-wa-text-secondary font-mono truncate max-w-[190px]">
                        ID: {user?.id}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          if (user?.id) {
                            navigator.clipboard?.writeText(user.id).catch(() => {});
                            setUserIdCopied(true);
                            setTimeout(() => setUserIdCopied(false), 1500);
                          }
                        }}
                        className="text-[10px] text-wa-green hover:underline flex items-center gap-0.5 shrink-0"
                        title="Copy User ID"
                      >
                        <Copy className="w-3 h-3" />
                        {userIdCopied ? 'Copied' : 'Copy'}
                      </button>
                    </div>
                    <div className="flex items-center gap-3 mt-2">
                      <button
                        type="button"
                        disabled={avatarUploading}
                        onClick={() => fileInputRef.current?.click()}
                        className="text-[11px] font-medium text-wa-green hover:underline"
                      >
                        {avatarUploading ? 'Uploading...' : 'Change Photo'}
                      </button>
                      {user?.profile?.avatarUrl && (
                        <button
                          type="button"
                          disabled={avatarUploading}
                          onClick={handleRemoveAvatar}
                          className="text-[11px] font-medium text-rose-500 hover:underline"
                        >
                          Remove
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {profileError && (
                  <div className="p-3 bg-rose-500/15 border border-rose-500/30 rounded-lg text-xs text-rose-500">
                    {profileError}
                  </div>
                )}

                <div>
                  <label className="block text-xs font-medium text-wa-text-secondary mb-1">Your Name</label>
                  <input
                    type="text"
                    required
                    maxLength={50}
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-wa-bg-header border border-wa-border rounded-lg text-sm text-wa-text-primary focus:outline-none focus:border-wa-green"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-wa-text-secondary mb-1">Username</label>
                  <div className="flex items-center bg-wa-bg-header border border-wa-border rounded-lg overflow-hidden focus-within:border-wa-green">
                    <span className="pl-3.5 pr-1 text-sm text-wa-text-secondary select-none">@</span>
                    <input
                      type="text"
                      required
                      maxLength={30}
                      value={username}
                      onChange={(e) => setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ''))}
                      placeholder="username"
                      className="w-full pr-3.5 py-2.5 bg-transparent text-sm text-wa-text-primary focus:outline-none"
                    />
                  </div>
                  <p
                    className={`text-[10px] mt-1 ${
                      usernameStatus === 'taken'
                        ? 'text-rose-500'
                        : usernameStatus === 'available'
                        ? 'text-wa-green'
                        : 'text-wa-text-secondary'
                    }`}
                  >
                    {usernameMessage || '3–30 lowercase letters, numbers, or underscores.'}
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-medium text-wa-text-secondary mb-1">About</label>
                  <input
                    type="text"
                    maxLength={250}
                    value={bio}
                    onChange={(e) => setBio(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-wa-bg-header border border-wa-border rounded-lg text-sm text-wa-text-primary focus:outline-none focus:border-wa-green"
                  />
                </div>

                <div className="flex items-center gap-3 pt-1">
                  <button
                    type="submit"
                    disabled={saving || usernameStatus === 'taken' || usernameStatus === 'checking'}
                    className="py-2.5 px-4 bg-wa-green hover:bg-wa-green-dark text-white rounded-lg text-xs font-medium transition-all disabled:opacity-50"
                  >
                    {saving ? 'Saving...' : 'Save Profile Changes'}
                  </button>
                  {profileSaved && (
                    <span className="text-xs font-medium text-wa-green flex items-center gap-1">
                      <Check className="w-3.5 h-3.5" /> Saved
                    </span>
                  )}
                </div>
              </form>
            )}

            {/* SUB-PAGE: APPEARANCE */}
            {activePage === 'appearance' && (
              <div className="space-y-5">
                <div className="flex items-center justify-between">
                  <p className="text-xs text-wa-text-secondary">
                    Customize theme mode and accent color across your account.
                  </p>
                  {(savingAppearance || appearanceSaved) && (
                    <span className="text-[11px] font-medium text-wa-green flex items-center gap-1 shrink-0">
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

                {appearanceError && <p className="text-xs text-rose-500">{appearanceError}</p>}

                <div>
                  <label className="block text-xs font-medium text-wa-text-secondary mb-2">Theme Mode</label>
                  <div className="grid grid-cols-3 gap-2.5">
                    <button
                      type="button"
                      onClick={() => handleAppearanceChange(() => setThemeMode('SYSTEM'))}
                      aria-label="System theme mode"
                      title="System"
                      className={`flex items-center justify-center gap-2 p-2.5 rounded-xl border transition-all ${
                        themeMode === 'SYSTEM'
                          ? 'border-wa-green bg-wa-green/10 ring-1 ring-wa-green'
                          : 'border-wa-border bg-wa-bg-header hover:bg-wa-bg-active'
                      }`}
                    >
                      <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-[#111b21] via-[#111b21] to-[#efeae2] border border-wa-border flex items-center justify-center text-white shrink-0">
                        <Monitor className="w-4 h-4 drop-shadow" />
                      </div>
                      {themeMode === 'SYSTEM' && <Check className="w-3.5 h-3.5 text-wa-green shrink-0" />}
                    </button>

                    <button
                      type="button"
                      onClick={() => handleAppearanceChange(() => setThemeMode('DARK'))}
                      aria-label="Dark theme mode"
                      title="Dark"
                      className={`flex items-center justify-center gap-2 p-2.5 rounded-xl border transition-all ${
                        themeMode === 'DARK'
                          ? 'border-wa-green bg-wa-green/10 ring-1 ring-wa-green'
                          : 'border-wa-border bg-wa-bg-header hover:bg-wa-bg-active'
                      }`}
                    >
                      <div className="w-8 h-8 rounded-lg bg-[#111b21] border border-[#222e35] flex items-center justify-center text-[#e9edef] shrink-0">
                        <Moon className="w-4 h-4" />
                      </div>
                      {themeMode === 'DARK' && <Check className="w-3.5 h-3.5 text-wa-green shrink-0" />}
                    </button>

                    <button
                      type="button"
                      onClick={() => handleAppearanceChange(() => setThemeMode('LIGHT'))}
                      aria-label="Light theme mode"
                      title="Light"
                      className={`flex items-center justify-center gap-2 p-2.5 rounded-xl border transition-all ${
                        themeMode === 'LIGHT'
                          ? 'border-wa-green bg-wa-green/10 ring-1 ring-wa-green'
                          : 'border-wa-border bg-wa-bg-header hover:bg-wa-bg-active'
                      }`}
                    >
                      <div className="w-8 h-8 rounded-lg bg-[#efeae2] border border-[#d1d7db] flex items-center justify-center text-[#111b21] shrink-0">
                        <Sun className="w-4 h-4" />
                      </div>
                      {themeMode === 'LIGHT' && <Check className="w-3.5 h-3.5 text-wa-green shrink-0" />}
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-wa-text-secondary mb-2">
                    Primary Accent Color
                  </label>
                  <div className="grid grid-cols-6 gap-2.5">
                    {colorOptions.map((opt) => {
                      const selected = primaryColor === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => handleAppearanceChange(() => setPrimaryColor(opt.id))}
                          aria-label={opt.label}
                          title={opt.label}
                          className={`flex items-center justify-center p-2 rounded-xl border transition-all ${
                            selected
                              ? 'border-wa-green bg-wa-green/10 ring-1 ring-wa-green scale-105'
                              : 'border-wa-border bg-wa-bg-header hover:bg-wa-bg-active'
                          }`}
                        >
                          <span
                            className="w-6 h-6 rounded-full shrink-0 flex items-center justify-center text-white shadow-sm"
                            style={{ backgroundColor: opt.primary }}
                          >
                            {selected && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {/* SUB-PAGE: PRIVACY */}
            {activePage === 'privacy' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <p className="text-xs text-wa-text-secondary">
                    Control who sees your activity and read receipts.
                  </p>
                  {privacySaved && (
                    <span className="text-[11px] font-medium text-wa-green flex items-center gap-1">
                      <Check className="w-3.5 h-3.5" /> Saved
                    </span>
                  )}
                </div>

                <div className="bg-wa-bg-header p-4 rounded-xl border border-wa-border space-y-2.5">
                  <label className="block text-xs font-medium text-wa-text-secondary">
                    Phone Number Visibility
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    {(
                      [
                        { id: 'EVERYONE', label: 'Everyone' },
                        { id: 'FRIENDS_ONLY', label: 'Friends' },
                        { id: 'NOBODY', label: 'Nobody' },
                      ] as const
                    ).map((opt) => {
                      const active = phoneNumberPrivacy === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            setPhoneNumberPrivacy(opt.id);
                            handlePrivacyChange({ phoneNumberPrivacy: opt.id });
                          }}
                          className={`py-2 px-3 rounded-lg border text-xs font-medium transition-all ${
                            active
                              ? 'border-wa-green bg-wa-green/15 text-wa-green'
                              : 'border-wa-border bg-wa-bg-panel text-wa-text-primary hover:bg-wa-bg-active'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                  <p className="text-[11px] text-wa-text-secondary">
                    Controls who can see your phone number on your profile and search or add you using your phone number.
                  </p>
                </div>

                <div className="bg-wa-bg-header p-4 rounded-xl border border-wa-border space-y-2.5">
                  <label className="block text-xs font-medium text-wa-text-secondary">
                    Last Seen Visibility
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    {(
                      [
                        { id: 'EVERYONE', label: 'Everyone' },
                        { id: 'FRIENDS_ONLY', label: 'Friends' },
                        { id: 'NOBODY', label: 'Nobody' },
                      ] as const
                    ).map((opt) => {
                      const active = lastSeenPrivacy === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            setLastSeenPrivacy(opt.id);
                            handlePrivacyChange({ lastSeenPrivacy: opt.id });
                          }}
                          className={`py-2 px-3 rounded-lg border text-xs font-medium transition-all ${
                            active
                              ? 'border-wa-green bg-wa-green/15 text-wa-green'
                              : 'border-wa-border bg-wa-bg-panel text-wa-text-primary hover:bg-wa-bg-active'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="bg-wa-bg-header rounded-xl border border-wa-border divide-y divide-wa-border">
                  <label className="flex items-center justify-between p-4 cursor-pointer">
                    <div>
                      <span className="text-sm font-medium text-wa-text-primary block">Show Online Status</span>
                      <span className="text-xs text-wa-text-secondary">
                        Let friends see when you are actively online
                      </span>
                    </div>
                    <input
                      type="checkbox"
                      checked={isOnlineVisible}
                      onChange={(e) => {
                        const val = e.target.checked;
                        setIsOnlineVisible(val);
                        handlePrivacyChange({ isOnlineVisible: val });
                      }}
                      className="w-4 h-4 accent-wa-green"
                    />
                  </label>

                  <label className="flex items-center justify-between p-4 cursor-pointer">
                    <div>
                      <span className="text-sm font-medium text-wa-text-primary block">
                        Read Receipts (Blue Ticks)
                      </span>
                      <span className="text-xs text-wa-text-secondary">
                        Send and view blue read receipts in 1-on-1 chats
                      </span>
                    </div>
                    <input
                      type="checkbox"
                      checked={readReceiptsEnabled}
                      onChange={(e) => {
                        const val = e.target.checked;
                        setReadReceiptsEnabled(val);
                        handlePrivacyChange({ readReceiptsEnabled: val });
                      }}
                      className="w-4 h-4 accent-wa-green"
                    />
                  </label>
                </div>

                <div className="bg-wa-bg-header rounded-xl p-4 border border-wa-border space-y-4">
                  <div>
                    <label className="block text-sm font-medium text-wa-text-primary mb-1">
                      Who Can Call Me
                    </label>
                    <p className="text-xs text-wa-text-secondary mb-3">
                      Server-enforced call privacy for incoming voice calls.
                    </p>
                    <div className="grid grid-cols-2 gap-2">
                      {(
                        [
                          { id: 'FRIENDS_ONLY', label: 'Friends Only' },
                          { id: 'NOBODY', label: 'Nobody' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => void handleCallSettingsChange({ allowCallsFrom: opt.id })}
                          className={`py-2 px-3 rounded-lg text-xs font-medium border transition-colors ${
                            callSettings.allowCallsFrom === opt.id
                              ? 'border-wa-green bg-wa-green/15 text-wa-green'
                              : 'border-wa-border bg-wa-bg-panel text-wa-text-secondary hover:text-wa-text-primary'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <label className="flex items-center justify-between pt-2 border-t border-wa-border cursor-pointer">
                    <div>
                      <span className="text-sm font-medium text-wa-text-primary block">
                        Allow Group Call Invites
                      </span>
                      <span className="text-xs text-wa-text-secondary">
                        Let friends invite you into multi-party voice calls
                      </span>
                    </div>
                    <input
                      type="checkbox"
                      checked={callSettings.allowGroupInvites}
                      onChange={(e) =>
                        void handleCallSettingsChange({ allowGroupInvites: e.target.checked })
                      }
                      className="w-4 h-4 accent-wa-green"
                    />
                  </label>

                  <label className="flex items-center justify-between pt-2 border-t border-wa-border cursor-pointer">
                    <div>
                      <span className="text-sm font-medium text-wa-text-primary block">
                        Low Data Calling Mode
                      </span>
                      <span className="text-xs text-wa-text-secondary">
                        Cap outbound Opus audio bitrate (~24 kbps) on slow connections
                      </span>
                    </div>
                    <input
                      type="checkbox"
                      checked={callSettings.lowDataMode}
                      onChange={(e) =>
                        void handleCallSettingsChange({ lowDataMode: e.target.checked })
                      }
                      className="w-4 h-4 accent-wa-green"
                    />
                  </label>
                </div>

                <div className="bg-wa-bg-header p-4 rounded-xl border border-wa-border space-y-3">
                  <div>
                    <span className="text-sm font-medium text-wa-text-primary block">
                      Live Call Subtitles & Translation
                    </span>
                    <span className="text-xs text-wa-text-secondary">
                      On-device E2EE speech captions translated into your preferred language
                    </span>
                  </div>

                  <label className="flex items-center justify-between pt-2 border-t border-wa-border cursor-pointer">
                    <div>
                      <span className="text-sm font-medium text-wa-text-primary block">
                        Auto-Enable Call Subtitles
                      </span>
                      <span className="text-xs text-wa-text-secondary">
                        Turn on live captions automatically when calls connect
                      </span>
                    </div>
                    <input
                      type="checkbox"
                      checked={Boolean(callSettings.subtitlesEnabled)}
                      onChange={(e) =>
                        void handleCallSettingsChange({ subtitlesEnabled: e.target.checked })
                      }
                      className="w-4 h-4 accent-wa-green"
                    />
                  </label>

                  <div>
                    <label className="block text-xs font-medium text-wa-text-secondary mb-1">
                      Language I Speak (Voice Recognition)
                    </label>
                    <select
                      value={callSettings.spokenLanguage || 'en-US'}
                      onChange={(e) =>
                        void handleCallSettingsChange({ spokenLanguage: e.target.value })
                      }
                      className="w-full px-3 py-2 bg-wa-bg-panel border border-wa-border rounded-lg text-sm text-wa-text-primary focus:outline-none focus:border-wa-green"
                    >
                      {CALL_SUBTITLE_LANGUAGES.map((lang) => (
                        <option key={lang.bcp47} value={lang.bcp47}>
                          {lang.label} ({lang.nativeLabel})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-wa-text-secondary mb-1">
                      Translate Subtitles Into (Language I Read)
                    </label>
                    <select
                      value={callSettings.subtitleLanguage || 'en'}
                      onChange={(e) =>
                        void handleCallSettingsChange({ subtitleLanguage: e.target.value })
                      }
                      className="w-full px-3 py-2 bg-wa-bg-panel border border-wa-border rounded-lg text-sm text-wa-text-primary focus:outline-none focus:border-wa-green"
                    >
                      {CALL_SUBTITLE_LANGUAGES.map((lang) => (
                        <option key={lang.code} value={lang.code}>
                          {lang.label} ({lang.nativeLabel})
                        </option>
                      ))}
                    </select>
                  </div>

                  <label className="flex items-center justify-between pt-2 border-t border-wa-border cursor-pointer">
                    <div>
                      <span className="text-sm font-medium text-wa-text-primary block">
                        Show Original + Translated Text
                      </span>
                      <span className="text-xs text-wa-text-secondary">
                        Display speaker&apos;s original transcript below translation
                      </span>
                    </div>
                    <input
                      type="checkbox"
                      checked={callSettings.showOriginalSubtitles ?? true}
                      onChange={(e) =>
                        void handleCallSettingsChange({ showOriginalSubtitles: e.target.checked })
                      }
                      className="w-4 h-4 accent-wa-green"
                    />
                  </label>

                  <div>
                    <span className="block text-xs font-medium text-wa-text-secondary mb-1.5">
                      Subtitle Text Size
                    </span>
                    <div className="grid grid-cols-3 gap-2">
                      {(['SMALL', 'MEDIUM', 'LARGE'] as SubtitleTextSize[]).map((sz) => {
                        const active = (callSettings.subtitleTextSize || 'MEDIUM') === sz;
                        return (
                          <button
                            key={sz}
                            type="button"
                            onClick={() => void handleCallSettingsChange({ subtitleTextSize: sz })}
                            className={`py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                              active
                                ? 'bg-wa-green/20 border-wa-green text-wa-green'
                                : 'bg-wa-bg-panel border-wa-border text-wa-text-secondary hover:text-wa-text-primary'
                            }`}
                          >
                            {sz === 'SMALL' ? 'Small' : sz === 'LARGE' ? 'Large' : 'Medium'}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                <div className="bg-wa-bg-header p-4 rounded-xl border border-wa-border flex justify-between items-center">
                  <div>
                    <span className="text-sm font-medium text-wa-text-primary block">Maximum Friends Limit</span>
                    <span className="text-xs text-wa-text-secondary">
                      Capacity: {user?.friendCount || 0} of {user?.maxFriends ?? MAX_FRIENDS_LIMIT} allowed friends.
                    </span>
                  </div>
                  <span className={`text-xs font-semibold px-2.5 py-1 rounded-lg ${(user?.friendCount || 0) >= (user?.maxFriends ?? MAX_FRIENDS_LIMIT) ? 'text-rose-400 bg-rose-500/15' : 'text-wa-green bg-wa-green/15'}`}>
                    {user?.friendCount || 0} / {user?.maxFriends ?? MAX_FRIENDS_LIMIT}
                  </span>
                </div>
              </div>
            )}

            {/* SUB-PAGE: NOTIFICATIONS */}
            {activePage === 'notifications' && (
              <div className="space-y-4">
                {browserPermission !== 'granted' && browserPermission !== 'unsupported' && (
                  <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/40 flex items-center justify-between gap-3">
                    <p className="text-xs text-wa-text-primary">
                      {browserPermission === 'denied'
                        ? 'Browser notifications are blocked. Enable them in your browser site settings to receive desktop alerts.'
                        : 'Enable browser notifications to receive desktop alerts when this tab is in the background.'}
                    </p>
                    {browserPermission === 'default' && (
                      <button
                        type="button"
                        onClick={() => void requestBrowserPermission()}
                        className="shrink-0 px-3 py-1.5 rounded-lg bg-wa-green text-white text-xs font-medium"
                      >
                        Enable
                      </button>
                    )}
                  </div>
                )}

                <div className="bg-wa-bg-header rounded-xl border border-wa-border divide-y divide-wa-border">
                  <label className="flex items-center justify-between p-4 cursor-pointer">
                    <div>
                      <span className="text-sm font-medium text-wa-text-primary block">
                        All Notifications
                      </span>
                      <span className="text-xs text-wa-text-secondary">
                        Master switch synced across your mobile and web devices
                      </span>
                    </div>
                    <input
                      type="checkbox"
                      checked={browserAllowed && masterNotif.enabled}
                      disabled={browserPermission === 'denied'}
                      onChange={(e) =>
                        void updateNotifPreferences([
                          { category: NotificationCategory.ALL, enabled: e.target.checked },
                        ])
                      }
                      className="w-4 h-4 accent-wa-green"
                    />
                  </label>

                  {(
                    [
                      { cat: NotificationCategory.MESSAGES, label: 'Direct Messages & Replies' },
                      { cat: NotificationCategory.GROUPS, label: 'Group Messages & Updates' },
                      { cat: NotificationCategory.FRIENDS, label: 'Friend Requests & Accepts' },
                      { cat: NotificationCategory.CALLS, label: 'Incoming Voice Calls' },
                      { cat: NotificationCategory.MISSED_CALLS, label: 'Missed Call Alerts' },
                      { cat: NotificationCategory.SECURITY, label: 'Account & Security Alerts' },
                      { cat: NotificationCategory.SYSTEM, label: 'System Announcements' },
                    ] as const
                  ).map((row) => {
                    const pref = getNotifPref(row.cat);
                    return (
                      <label key={row.cat} className="flex items-center justify-between px-4 py-3 cursor-pointer">
                        <span className="text-sm text-wa-text-primary">{row.label}</span>
                        <input
                          type="checkbox"
                          checked={masterNotif.enabled && pref.enabled}
                          disabled={!masterNotif.enabled}
                          onChange={(e) =>
                            void updateNotifPreferences([
                              { category: row.cat, enabled: e.target.checked },
                            ])
                          }
                          className="w-4 h-4 accent-wa-green"
                        />
                      </label>
                    );
                  })}

                  <label className="flex items-center justify-between px-4 py-3 cursor-pointer">
                    <span className="text-sm text-wa-text-primary">Notification Sound</span>
                    <input
                      type="checkbox"
                      checked={masterNotif.soundEnabled}
                      onChange={(e) =>
                        void updateNotifPreferences([
                          { category: NotificationCategory.ALL, soundEnabled: e.target.checked },
                        ])
                      }
                      className="w-4 h-4 accent-wa-green"
                    />
                  </label>

                  <label className="flex items-center justify-between px-4 py-3 cursor-pointer">
                    <span className="text-sm text-wa-text-primary">Vibration (Mobile)</span>
                    <input
                      type="checkbox"
                      checked={masterNotif.vibrationEnabled}
                      onChange={(e) =>
                        void updateNotifPreferences([
                          { category: NotificationCategory.ALL, vibrationEnabled: e.target.checked },
                        ])
                      }
                      className="w-4 h-4 accent-wa-green"
                    />
                  </label>

                  <label className="flex items-center justify-between px-4 py-3 cursor-pointer">
                    <span className="text-sm text-wa-text-primary">Show Notification Previews</span>
                    <input
                      type="checkbox"
                      checked={masterNotif.showPreview}
                      onChange={(e) =>
                        void updateNotifPreferences([
                          { category: NotificationCategory.ALL, showPreview: e.target.checked },
                        ])
                      }
                      className="w-4 h-4 accent-wa-green"
                    />
                  </label>
                </div>

                <div className="bg-wa-bg-header p-4 rounded-xl border border-wa-border space-y-2.5">
                  <label className="block text-xs font-medium text-wa-text-secondary">
                    Lock Screen & Push Privacy
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    {(
                      [
                        { id: 'SHOW_ALL', label: 'Show All' },
                        { id: 'HIDE_CONTENT', label: 'Hide Content' },
                        { id: 'HIDE_ALL', label: 'Private' },
                      ] as const
                    ).map((opt) => {
                      const active = masterNotif.lockScreenPrivacy === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() =>
                            void updateNotifPreferences([
                              { category: NotificationCategory.ALL, lockScreenPrivacy: opt.id },
                            ])
                          }
                          className={`py-2 px-3 rounded-lg border text-xs font-medium transition-all ${
                            active
                              ? 'border-wa-green bg-wa-green/15 text-wa-green'
                              : 'border-wa-border bg-wa-bg-panel text-wa-text-primary hover:bg-wa-bg-active'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {/* SUB-PAGE: LINKED E2EE DEVICES */}
            {activePage === 'devices' && (
              <div className="space-y-3">
                <p className="text-xs text-wa-text-secondary">
                  Devices holding end-to-end encryption identity keys for your account.
                </p>
                {devices.length === 0 ? (
                  <div className="bg-wa-bg-header p-5 rounded-xl border border-wa-border text-center text-xs text-wa-text-secondary">
                    No E2EE devices registered yet.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {devices.map((dev) => (
                      <div
                        key={dev.id}
                        className="bg-wa-bg-header px-3.5 py-3 rounded-xl border border-wa-border flex items-center justify-between text-xs"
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
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* SUB-PAGE: ACCOUNT & SECURITY */}
            {activePage === 'account' && (
              <div className="space-y-5">
                <div className="bg-wa-bg-header p-4 rounded-xl border border-wa-border flex justify-between items-center">
                  <div>
                    <span className="text-sm font-medium text-wa-text-primary block">Log out</span>
                    <span className="text-xs text-wa-text-secondary">End your session on this browser</span>
                  </div>
                  <button
                    type="button"
                    onClick={logout}
                    className="px-4 py-2 bg-wa-bg-panel hover:bg-wa-bg-active text-wa-text-primary border border-wa-border rounded-lg text-xs font-medium flex items-center gap-2 transition-colors"
                  >
                    <LogOut className="w-4 h-4" />
                    Log out
                  </button>
                </div>

                <div className="rounded-xl border border-rose-500/25 bg-rose-500/10 p-5">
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
                        type="button"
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
            )}
          </div>
        </div>
      </div>

      {/* AVATAR CROP & POSITION MODAL */}
      {cropImageSrc && (
        <AvatarCropModal
          imageSrc={cropImageSrc}
          onCancel={() => {
            URL.revokeObjectURL(cropImageSrc);
            setCropImageSrc(null);
          }}
          onSave={handleSaveCroppedAvatar}
        />
      )}

      {/* MASTER ACCOUNT DELETION CONFIRMATION MODAL */}
      {showDeleteModal && (
        <div className="fixed inset-0 bg-black/75 z-[60] flex items-center justify-center p-4 select-none">
          <div className="bg-wa-bg-header border border-rose-500/40 rounded-2xl w-full max-w-md overflow-hidden p-6 text-center">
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
