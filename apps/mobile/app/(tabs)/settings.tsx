import React, { useState, useMemo, useEffect } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  TextInput,
  Modal,
  ScrollView,
  Switch,
  BackHandler,
  Image,
  Platform,
  ActivityIndicator,
  NativeModules,
  AppState,
} from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { apiClient } from '../../lib/app-services';
import { useAuth } from '../../lib/app-context';
import { useAppUpdater } from '../../lib/app-updater';
import { useMobileCall } from '../../lib/call-manager';
import {
  ACCOUNT_DELETION_CONFIRM_PHRASE,
  CALL_SUBTITLE_LANGUAGES,
  CallSettings,
  LockScreenPrivacy,
  MAX_FRIENDS_LIMIT,
  NotificationCategory,
  SubtitleTextSize,
  ThemePalette,
  UserDevice,
} from '@messenger/shared';
import { useMobileNotifications } from '../../lib/notification-context';

const USERNAME_PATTERN = /^[a-z0-9_]{3,30}$/;
import { useMobileTheme } from '../../lib/theme';
import { showAlert } from '../../lib/alert';
import { AvatarCropModal } from '../../components/AvatarCropModal';
import {
  Check,
  Moon,
  Sun,
  Monitor,
  Palette,
  Shield,
  Smartphone,
  UserCheck,
  Trash2,
  ChevronRight,
  ArrowLeft,
  AlertOctagon,
  LogOut,
  Camera,
  Bell,
  Download,
  RefreshCw,
  Sparkles,
  Wrench,
  ShieldCheck,
  CheckCircle2,
  X,
  Languages,
} from 'lucide-react-native';

type SettingsPage =
  | 'menu'
  | 'profile'
  | 'appearance'
  | 'privacy'
  | 'notifications'
  | 'devices'
  | 'updates'
  | 'account';

const PAGE_TITLES: Record<SettingsPage, string> = {
  menu: 'Settings',
  profile: 'Profile',
  appearance: 'Appearance',
  privacy: 'Privacy',
  notifications: 'Notifications',
  devices: 'Linked E2EE Devices',
  updates: 'App Updates',
  account: 'Account & Security',
};

export default function SettingsScreen() {
  const { user, logout, refreshUser } = useAuth();
  const {
    themeMode,
    resolvedThemeMode,
    primaryColor,
    colorOptions,
    palette,
    savingAppearance,
    setThemeMode,
    setPrimaryColor,
  } = useMobileTheme();
  const {
    preferences: notifPrefs,
    osPermission,
    updatePreferences: updateNotifPreferences,
    requestOsPermission,
    openOsSettings,
  } = useMobileNotifications();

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
  const osDenied = osPermission === 'denied';
  const osGranted = osPermission === 'granted';
  const [canFullScreenCalls, setCanFullScreenCalls] = useState(true);
  useEffect(() => {
    if (Platform.OS !== 'android' || !NativeModules?.CallAudioBridge?.canUseFullScreenIntent) return;
    const check = () => {
      void NativeModules.CallAudioBridge.canUseFullScreenIntent()
        .then((allowed: boolean) => setCanFullScreenCalls(Boolean(allowed)))
        .catch(() => {});
    };
    check();
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') check();
    });
    return () => sub.remove();
  }, []);
  const styles = useMemo(() => createStyles(palette), [palette]);

  const {
    installedVersion,
    latestRelease,
    releaseHistory,
    updateAvailable,
    isMandatory,
    status: updateStatus,
    downloadProgress,
    downloadedBytes,
    totalBytes,
    downloadedApkUri,
    lastCheckedAt,
    errorMessage: updateError,
    checkForUpdates,
    downloadAndInstall,
    installDownloadedApk,
    cancelDownload,
  } = useAppUpdater();
  const params = useLocalSearchParams<{ page?: string }>();
  const [activePage, setActivePage] = useState<SettingsPage>('menu');

  useEffect(() => {
    const requestedPage = params?.page as SettingsPage | undefined;
    if (
      requestedPage &&
      ['menu', 'profile', 'appearance', 'privacy', 'notifications', 'devices', 'updates', 'account'].includes(
        requestedPage
      )
    ) {
      setActivePage(requestedPage);
    }
  }, [params?.page]);

  useEffect(() => {
    if (activePage === 'updates' && !lastCheckedAt && updateStatus === 'idle') {
      void checkForUpdates();
    }
  }, [activePage, checkForUpdates, lastCheckedAt, updateStatus]);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deletionOtp, setDeletionOtp] = useState('');
  const [confirmPhrase, setConfirmPhrase] = useState('');
  const [devOtp, setDevOtp] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [appearanceSaved, setAppearanceSaved] = useState(false);

  // Profile, Privacy & Linked E2EE Devices state
  const [displayName, setDisplayName] = useState(user?.profile?.displayName || '');
  const [username, setUsername] = useState(user?.profile?.username || '');
  const [bio, setBio] = useState(user?.profile?.bio || '');
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileSaved, setProfileSaved] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [avatarUploading, setAvatarUploading] = useState(false);
  const [usernameStatus, setUsernameStatus] = useState<'idle' | 'checking' | 'available' | 'taken'>('idle');
  const [usernameMessage, setUsernameMessage] = useState<string | null>(null);
  const [cropTarget, setCropTarget] = useState<{ uri: string; width: number; height: number } | null>(null);

  const [lastSeenPrivacy, setLastSeenPrivacy] = useState<'EVERYONE' | 'FRIENDS_ONLY' | 'NOBODY'>(
    user?.profile?.lastSeenPrivacy || 'FRIENDS_ONLY'
  );
  const [phoneNumberPrivacy, setPhoneNumberPrivacy] = useState<'EVERYONE' | 'FRIENDS_ONLY' | 'NOBODY'>(
    user?.profile?.phoneNumberPrivacy || 'FRIENDS_ONLY'
  );
  const [isOnlineVisible, setIsOnlineVisible] = useState<boolean>(
    user?.profile?.isOnlineVisible ?? true
  );
  const [readReceiptsEnabled, setReadReceiptsEnabled] = useState<boolean>(
    user?.profile?.readReceiptsEnabled ?? true
  );
  const [devices, setDevices] = useState<UserDevice[]>([]);
  const { refreshCallSettings } = useMobileCall();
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
  const [subtitleLangModalMode, setSubtitleLangModalMode] = useState<'SPOKEN' | 'SUBTITLE' | null>(null);
  const [mlkitPreparing, setMlkitPreparing] = useState(false);
  const [mlkitReady, setMlkitReady] = useState<boolean | null>(null);

  useEffect(() => {
    setDisplayName(user?.profile?.displayName || '');
    setUsername(user?.profile?.username || '');
    setBio(user?.profile?.bio || '');
    setLastSeenPrivacy(user?.profile?.lastSeenPrivacy || 'FRIENDS_ONLY');
    setPhoneNumberPrivacy(user?.profile?.phoneNumberPrivacy || 'FRIENDS_ONLY');
    setIsOnlineVisible(user?.profile?.isOnlineVisible ?? true);
    setReadReceiptsEnabled(user?.profile?.readReceiptsEnabled ?? true);
  }, [user]);

  useEffect(() => {
    if (!user?.id) return;
    apiClient
      .getCallSettings()
      .then((res) => {
        if (res.success && res.data) {
          setCallSettings(res.data);
        }
      })
      .catch(() => {});
  }, [user?.id]);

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
        const res = await apiClient.checkUsernameAvailability(normalized);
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

  useEffect(() => {
    if (activePage === 'menu') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setActivePage('menu');
      return true;
    });
    return () => sub.remove();
  }, [activePage]);

  const loadDevices = async () => {
    try {
      const res = await apiClient.getMyDevices();
      if (res.success && res.data) {
        setDevices(res.data);
      }
    } catch {}
  };

  useEffect(() => {
    loadDevices();
  }, []);

  const handleSaveProfile = async () => {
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

    setSavingProfile(true);
    try {
      await apiClient.updateProfile({
        displayName: trimmedName,
        username: normalizedUsername,
        bio: bio.trim(),
      });
      await refreshUser();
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
      setSavingProfile(false);
    }
  };

  const handlePickAvatar = async () => {
    setProfileError(null);
    try {
      if (Platform.OS !== 'web') {
        const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!perm.granted) {
          showAlert('Permission Required', 'Please allow photo library access to choose a profile image.');
          return;
        }
      }
      const res = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: false,
        quality: 1,
      });
      if (res.canceled || !res.assets?.[0]) return;
      const asset = res.assets[0];
      setCropTarget({
        uri: asset.uri,
        width: asset.width || 1000,
        height: asset.height || 1000,
      });
    } catch (err: any) {
      setProfileError(err?.message || 'Unable to open photo picker');
    }
  };

  const handleSaveCroppedAvatar = async (croppedUri: string) => {
    setAvatarUploading(true);
    setProfileError(null);
    try {
      const formData = new FormData();
      const fileName = `avatar_${Date.now()}.jpg`;
      if (Platform.OS === 'web') {
        const resp = await fetch(croppedUri);
        const blob = await resp.blob();
        formData.append('file', blob, fileName);
      } else {
        formData.append('file', {
          uri: croppedUri,
          name: fileName,
          type: 'image/jpeg',
        } as any);
      }

      const uploadRes = await apiClient.uploadAvatar(formData);
      if (!uploadRes.success) {
        throw new Error(uploadRes.message || 'Avatar upload failed');
      }
      await refreshUser();
      setCropTarget(null);
      setProfileSaved(true);
      setTimeout(() => setProfileSaved(false), 1800);
    } catch (err: any) {
      setProfileError(err?.message || 'Failed to upload profile photo');
    } finally {
      setAvatarUploading(false);
    }
  };

  const handleRemoveAvatar = async () => {
    setAvatarUploading(true);
    setProfileError(null);
    try {
      const res = await apiClient.removeAvatar();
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

  const handleUpdatePrivacy = async (patch: {
    lastSeenPrivacy?: 'EVERYONE' | 'FRIENDS_ONLY' | 'NOBODY';
    phoneNumberPrivacy?: 'EVERYONE' | 'FRIENDS_ONLY' | 'NOBODY';
    isOnlineVisible?: boolean;
    readReceiptsEnabled?: boolean;
  }) => {
    try {
      await apiClient.updateProfile(patch);
      await refreshUser();
    } catch (err: any) {
      showAlert('Privacy Error', err?.message || 'Failed to update privacy settings');
    }
  };

  const handleUpdateCallSettings = async (patch: Partial<CallSettings>) => {
    const previous = callSettings;
    setCallSettings((prev) => ({ ...prev, ...patch }));
    try {
      const res = await apiClient.updateCallSettings(patch);
      if (res.success && res.data) {
        setCallSettings(res.data);
      }
      refreshCallSettings();
    } catch (err: any) {
      setCallSettings(previous);
      showAlert('Calling Settings Error', err?.message || 'Failed to save calling settings');
    }
  };

  useEffect(() => {
    if (Platform.OS !== 'android' || activePage !== 'privacy') return;
    if (!NativeModules?.CallAudioBridge?.isTranslationPairReady) return;
    const srcIso = (callSettings.spokenLanguage || 'en-US').split(/[-_]/)[0].toLowerCase();
    const tgtIso = (callSettings.subtitleLanguage || 'en').split(/[-_]/)[0].toLowerCase();
    if (srcIso === tgtIso) {
      setMlkitReady(true);
      return;
    }
    NativeModules.CallAudioBridge.isTranslationPairReady(srcIso, tgtIso)
      .then((ready: boolean) => setMlkitReady(Boolean(ready)))
      .catch(() => setMlkitReady(null));
  }, [activePage, callSettings.spokenLanguage, callSettings.subtitleLanguage]);

  const handlePrepareOfflinePack = async () => {
    if (Platform.OS !== 'android' || !NativeModules?.CallAudioBridge?.prepareTranslationPair) return;
    const srcIso = (callSettings.spokenLanguage || 'en-US').split(/[-_]/)[0].toLowerCase();
    const tgtIso = (callSettings.subtitleLanguage || 'en').split(/[-_]/)[0].toLowerCase();
    setMlkitPreparing(true);
    try {
      const res = await NativeModules.CallAudioBridge.prepareTranslationPair(srcIso, tgtIso);
      setMlkitReady(Boolean(res?.ready));
      if (res?.ready) {
        showAlert('Offline Pack Ready', 'On-device translation model is downloaded and ready for calls.');
      } else {
        showAlert('Download Incomplete', res?.error || 'Check network connection and try again.');
      }
    } catch (err: any) {
      showAlert('Model Download Failed', err?.message || 'Unable to prepare offline translation model');
    } finally {
      setMlkitPreparing(false);
    }
  };

  const handleRevokeDevice = async (deviceId: string) => {
    try {
      await apiClient.revokeDevice(deviceId);
      setDevices((prev) => prev.map((d) => (d.deviceId === deviceId ? { ...d, isRevoked: true } : d)));
    } catch (err: any) {
      showAlert('Device Error', err?.message || 'Failed to revoke device');
    }
  };

  const handleAppearance = async (action: () => Promise<void>) => {
    setAppearanceSaved(false);
    try {
      await action();
      setAppearanceSaved(true);
      setTimeout(() => setAppearanceSaved(false), 1800);
    } catch (err: any) {
      showAlert('Appearance Error', err?.message || 'Failed to save appearance preference');
    }
  };

  const handleRequestDeletion = async () => {
    try {
      const res = await apiClient.requestAccountDeletion();
      if (res.data?.devOtp) {
        setDevOtp(res.data.devOtp);
      }
      setShowDeleteModal(true);
    } catch (err: any) {
      showAlert('Error', err.message || 'Failed to request deletion code');
    }
  };

  const handleExecuteDeletion = async () => {
    if (confirmPhrase !== ACCOUNT_DELETION_CONFIRM_PHRASE) {
      showAlert('Error', `You must exactly type "${ACCOUNT_DELETION_CONFIRM_PHRASE}"`);
      return;
    }

    setLoading(true);
    try {
      await apiClient.confirmAccountDeletion(deletionOtp.trim(), confirmPhrase);
      showAlert('Account Destroyed', 'Your account has been permanently and irreversibly deleted.');
      setShowDeleteModal(false);
      await logout();
    } catch (err: any) {
      showAlert('Deletion Failed', err.message);
    } finally {
      setLoading(false);
    }
  };

  const activeDevices = devices.filter((d) => !d.isRevoked);
  const activeColorLabel = colorOptions.find((c) => c.id === primaryColor)?.label || primaryColor;

  const menuItems: Array<{
    id: Exclude<SettingsPage, 'menu'>;
    title: string;
    subtitle: string;
    icon: React.ReactNode;
    danger?: boolean;
    badge?: string;
  }> = [
    {
      id: 'profile',
      title: 'Profile',
      subtitle: 'Display name, bio, username & phone number',
      icon: <UserCheck color={palette.primaryColor.primary} size={19} />,
    },
    {
      id: 'appearance',
      title: 'Appearance',
      subtitle: `Theme (${themeMode.toLowerCase()}) • ${activeColorLabel}`,
      icon: <Palette color={palette.primaryColor.primary} size={19} />,
    },
    {
      id: 'privacy',
      title: 'Privacy',
      subtitle: `Last seen, online status, read receipts • ${user?.friendCount || 0}/${user?.maxFriends ?? MAX_FRIENDS_LIMIT} friends`,
      icon: <Shield color={palette.primaryColor.primary} size={19} />,
    },
    {
      id: 'notifications',
      title: 'Notifications',
      subtitle: !osGranted
        ? 'System notifications permission needed'
        : masterNotif.enabled
          ? 'Calls, messages, groups & alerts active'
          : 'Notifications paused',
      icon: <Bell color={palette.primaryColor.primary} size={19} />,
    },
    {
      id: 'devices',
      title: 'Linked E2EE Devices',
      subtitle: `${activeDevices.length} active encrypted device${activeDevices.length === 1 ? '' : 's'}`,
      icon: <Smartphone color={palette.primaryColor.primary} size={19} />,
    },
    {
      id: 'updates',
      title: 'App Updates',
      subtitle: updateAvailable && latestRelease
        ? `v${latestRelease.versionName} available • Tap to install`
        : `Installed v${installedVersion.versionName} (Build ${installedVersion.versionCode})`,
      icon: <Download color={updateAvailable ? '#10b981' : palette.primaryColor.primary} size={19} />,
      badge: updateAvailable ? 'NEW' : undefined,
    },
    {
      id: 'account',
      title: 'Account & Security',
      subtitle: 'Log out or permanently delete your account',
      icon: <AlertOctagon color="#ef4444" size={19} />,
      danger: true,
    },
  ];

  return (
    <View style={styles.screen}>
      {/* Sub-page navigation header */}
      {activePage !== 'menu' && (
        <View style={styles.subHeader}>
          <TouchableOpacity
            onPress={() => setActivePage('menu')}
            style={styles.backBtn}
            accessibilityLabel="Back to Settings"
          >
            <ArrowLeft color={palette.textPrimary} size={22} />
          </TouchableOpacity>
          <Text style={styles.subHeaderTitle}>{PAGE_TITLES[activePage]}</Text>
        </View>
      )}

      <ScrollView style={styles.container} contentContainerStyle={styles.scrollContent}>
        {/* MAIN SETTINGS MENU */}
        {activePage === 'menu' && (
          <>
            <TouchableOpacity
              style={styles.card}
              activeOpacity={0.75}
              onPress={() => setActivePage('profile')}
            >
              <View style={styles.avatar}>
                {user?.profile?.avatarUrl ? (
                  <Image
                    source={{ uri: apiClient.resolveMediaUrl(user.profile.avatarUrl) }}
                    style={styles.avatarImg}
                  />
                ) : (
                  <Text style={styles.avatarText}>
                    {user?.profile?.displayName?.[0]?.toUpperCase() || 'U'}
                  </Text>
                )}
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.name}>{user?.profile?.displayName || 'User'}</Text>
                <Text style={styles.username} numberOfLines={1}>
                  {user?.profile?.bio || `@${user?.profile?.username || ''}`}
                </Text>
                <Text style={styles.phone}>{user?.phoneNumber}</Text>
              </View>
              <ChevronRight color={palette.textSecondary} size={20} />
            </TouchableOpacity>

            <View style={styles.menuList}>
              {menuItems.map((item, idx) => (
                <TouchableOpacity
                  key={item.id}
                  activeOpacity={0.7}
                  onPress={() => setActivePage(item.id)}
                  style={[
                    styles.menuRow,
                    idx < menuItems.length - 1 && styles.menuRowBorder,
                  ]}
                >
                  <View
                    style={[
                      styles.menuIconWrap,
                      {
                        backgroundColor: item.danger
                          ? 'rgba(239, 68, 68, 0.14)'
                          : `${palette.primaryColor.primary}20`,
                      },
                    ]}
                  >
                    {item.icon}
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.menuTitle}>{item.title}</Text>
                    <Text style={styles.menuSubtitle} numberOfLines={1}>
                      {item.subtitle}
                    </Text>
                  </View>
                  {(item as any).badge ? (
                    <View
                      style={{
                        backgroundColor: '#10b981',
                        paddingHorizontal: 8,
                        paddingVertical: 3,
                        borderRadius: 999,
                      }}
                    >
                      <Text style={{ color: '#ffffff', fontSize: 10, fontWeight: '700' }}>
                        {(item as any).badge}
                      </Text>
                    </View>
                  ) : null}
                  <ChevronRight color={palette.textSecondary} size={18} />
                </TouchableOpacity>
              ))}
            </View>
          </>
        )}

        {/* SUB-PAGE: PROFILE */}
        {activePage === 'profile' && (
          <View style={styles.sectionCard}>
            <View style={styles.profileBanner}>
              <TouchableOpacity
                style={styles.avatarWrap}
                onPress={handlePickAvatar}
                disabled={avatarUploading}
              >
                <View style={styles.avatarLarge}>
                  {user?.profile?.avatarUrl ? (
                    <Image
                      source={{ uri: apiClient.resolveMediaUrl(user.profile.avatarUrl) }}
                      style={styles.avatarLargeImg}
                    />
                  ) : (
                    <Text style={styles.avatarText}>
                      {user?.profile?.displayName?.[0]?.toUpperCase() || 'U'}
                    </Text>
                  )}
                </View>
                <View
                  style={[styles.cameraBadge, { backgroundColor: palette.primaryColor.primary, borderColor: palette.bgHeader }]}
                >
                  <Camera color="#ffffff" size={13} />
                </View>
              </TouchableOpacity>

              <View style={{ flex: 1 }}>
                <Text style={styles.name}>{user?.profile?.displayName}</Text>
                <Text style={styles.username}>@{user?.profile?.username}</Text>
                <Text style={styles.phone}>{user?.phoneNumber}</Text>
                <Text style={[styles.helperHint, { marginBottom: 2, marginTop: 2 }]} selectable numberOfLines={1}>
                  ID: {user?.id}
                </Text>
                <View style={styles.photoActionsRow}>
                  <TouchableOpacity onPress={handlePickAvatar} disabled={avatarUploading}>
                    <Text style={[styles.photoActionText, { color: palette.primaryColor.primary }]}>
                      {avatarUploading ? 'Uploading...' : 'Change Photo'}
                    </Text>
                  </TouchableOpacity>
                  {Boolean(user?.profile?.avatarUrl) && (
                    <TouchableOpacity onPress={handleRemoveAvatar} disabled={avatarUploading}>
                      <Text style={[styles.photoActionText, { color: '#ef4444' }]}>Remove</Text>
                    </TouchableOpacity>
                  )}
                </View>
              </View>
              {profileSaved && (
                <Text style={[styles.savedBadge, { color: palette.primaryColor.primary }]}>
                  Saved ✓
                </Text>
              )}
            </View>

            {profileError && (
              <View style={styles.errorBanner}>
                <Text style={styles.errorBannerText}>{profileError}</Text>
              </View>
            )}

            <Text style={styles.subLabel}>Display Name</Text>
            <TextInput
              style={styles.modalInput}
              value={displayName}
              onChangeText={setDisplayName}
              maxLength={50}
              placeholder="Display Name"
              placeholderTextColor={palette.textSecondary}
            />

            <Text style={styles.subLabel}>Username</Text>
            <View style={styles.usernameInputWrap}>
              <Text style={styles.atPrefix}>@</Text>
              <TextInput
                style={styles.usernameInput}
                value={username}
                onChangeText={(txt) => setUsername(txt.toLowerCase().replace(/[^a-z0-9_]/g, ''))}
                maxLength={30}
                autoCapitalize="none"
                autoCorrect={false}
                placeholder="username"
                placeholderTextColor={palette.textSecondary}
              />
            </View>
            <Text
              style={[
                styles.helperHint,
                usernameStatus === 'taken' && { color: '#ef4444' },
                usernameStatus === 'available' && { color: palette.primaryColor.primary },
              ]}
            >
              {usernameMessage || '3–30 lowercase letters, numbers, or underscores.'}
            </Text>

            <Text style={styles.subLabel}>Bio</Text>
            <TextInput
              style={styles.modalInput}
              value={bio}
              onChangeText={setBio}
              maxLength={250}
              placeholder="Hey there! I am using Zookd Messenger."
              placeholderTextColor={palette.textSecondary}
            />
            <TouchableOpacity
              style={[
                styles.saveBtn,
                { backgroundColor: palette.primaryColor.primary },
                (savingProfile || usernameStatus === 'taken' || usernameStatus === 'checking') && {
                  opacity: 0.5,
                },
              ]}
              onPress={handleSaveProfile}
              disabled={savingProfile || usernameStatus === 'taken' || usernameStatus === 'checking'}
            >
              <Text style={styles.saveBtnText}>{savingProfile ? 'Saving...' : 'Save Profile'}</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* SUB-PAGE: APPEARANCE */}
        {activePage === 'appearance' && (
          <View style={styles.sectionCard}>
            <View style={styles.sectionHeader}>
              <View style={styles.rowCenter}>
                <Palette color={palette.primaryColor.primary} size={16} />
                <Text style={[styles.cardTitle, { marginLeft: 8 }]}>THEME & ACCENT</Text>
              </View>
              {(savingAppearance || appearanceSaved) && (
                <Text style={[styles.savedBadge, { color: palette.primaryColor.primary }]}>
                  {savingAppearance ? 'Saving...' : 'Saved ✓'}
                </Text>
              )}
            </View>

            <Text style={styles.subLabel}>Theme Mode</Text>
            <View style={styles.modeRow}>
              <TouchableOpacity
                accessibilityLabel="System theme mode"
                style={[
                  styles.modeBtn,
                  themeMode === 'SYSTEM' && {
                    borderColor: palette.primaryColor.primary,
                    backgroundColor: `${palette.primaryColor.primary}1F`,
                  },
                ]}
                onPress={() => handleAppearance(() => setThemeMode('SYSTEM'))}
              >
                <Monitor
                  color={themeMode === 'SYSTEM' ? palette.primaryColor.primary : palette.textSecondary}
                  size={18}
                />
              </TouchableOpacity>

              <TouchableOpacity
                accessibilityLabel="Dark theme mode"
                style={[
                  styles.modeBtn,
                  themeMode === 'DARK' && {
                    borderColor: palette.primaryColor.primary,
                    backgroundColor: `${palette.primaryColor.primary}1F`,
                  },
                ]}
                onPress={() => handleAppearance(() => setThemeMode('DARK'))}
              >
                <Moon
                  color={themeMode === 'DARK' ? palette.primaryColor.primary : palette.textSecondary}
                  size={18}
                />
              </TouchableOpacity>

              <TouchableOpacity
                accessibilityLabel="Light theme mode"
                style={[
                  styles.modeBtn,
                  themeMode === 'LIGHT' && {
                    borderColor: palette.primaryColor.primary,
                    backgroundColor: `${palette.primaryColor.primary}1F`,
                  },
                ]}
                onPress={() => handleAppearance(() => setThemeMode('LIGHT'))}
              >
                <Sun
                  color={themeMode === 'LIGHT' ? palette.primaryColor.primary : palette.textSecondary}
                  size={18}
                />
              </TouchableOpacity>
            </View>

            <Text style={[styles.subLabel, { marginTop: 14 }]}>Primary Color</Text>
            <View style={[styles.swatchGrid, { gap: 10 }]}>
              {colorOptions.map((opt) => {
                const selected = primaryColor === opt.id;
                return (
                  <TouchableOpacity
                    key={opt.id}
                    accessibilityLabel={opt.label}
                    style={[
                      {
                        width: 44,
                        height: 44,
                        borderRadius: 14,
                        borderWidth: 1.5,
                        borderColor: selected ? palette.primaryColor.primary : palette.border,
                        backgroundColor: selected ? `${palette.primaryColor.primary}1A` : palette.bgChat,
                        alignItems: 'center',
                        justifyContent: 'center',
                      },
                    ]}
                    onPress={() => handleAppearance(() => setPrimaryColor(opt.id))}
                  >
                    <View style={[styles.swatchDot, { width: 26, height: 26, borderRadius: 13, backgroundColor: opt.primary }]}>
                      {selected && <Check color="#ffffff" size={14} />}
                    </View>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
        )}

        {/* SUB-PAGE: PRIVACY */}
        {activePage === 'privacy' && (
          <>
            <View style={styles.sectionCard}>
              <Text style={styles.subLabel}>Phone Number Visibility</Text>
              <View style={styles.modeRow}>
                {(
                  [
                    { id: 'EVERYONE', label: 'Everyone' },
                    { id: 'FRIENDS_ONLY', label: 'Friends' },
                    { id: 'NOBODY', label: 'Nobody' },
                  ] as const
                ).map((opt) => {
                  const active = phoneNumberPrivacy === opt.id;
                  return (
                    <TouchableOpacity
                      key={opt.id}
                      style={[
                        styles.modeBtn,
                        active && {
                          borderColor: palette.primaryColor.primary,
                          backgroundColor: `${palette.primaryColor.primary}1F`,
                        },
                      ]}
                      onPress={() => {
                        setPhoneNumberPrivacy(opt.id);
                        handleUpdatePrivacy({ phoneNumberPrivacy: opt.id });
                      }}
                    >
                      <Text style={styles.modeBtnText}>{opt.label}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
              <Text style={[styles.helperHint, { marginTop: 6, marginBottom: 14 }]}>
                Controls who can see your phone number and search or add you by phone number.
              </Text>

              <Text style={styles.subLabel}>Last Seen Visibility</Text>
              <View style={styles.modeRow}>
                {(
                  [
                    { id: 'EVERYONE', label: 'Everyone' },
                    { id: 'FRIENDS_ONLY', label: 'Friends' },
                    { id: 'NOBODY', label: 'Nobody' },
                  ] as const
                ).map((opt) => {
                  const active = lastSeenPrivacy === opt.id;
                  return (
                    <TouchableOpacity
                      key={opt.id}
                      style={[
                        styles.modeBtn,
                        active && {
                          borderColor: palette.primaryColor.primary,
                          backgroundColor: `${palette.primaryColor.primary}1F`,
                        },
                      ]}
                      onPress={() => {
                        setLastSeenPrivacy(opt.id);
                        handleUpdatePrivacy({ lastSeenPrivacy: opt.id });
                      }}
                    >
                      <Text style={styles.modeBtnText}>{opt.label}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <View style={styles.switchRow}>
                <Text style={styles.switchLabel}>Show Online Status</Text>
                <Switch
                  value={isOnlineVisible}
                  trackColor={{ true: palette.primaryColor.primary, false: palette.bgActive }}
                  onValueChange={(val) => {
                    setIsOnlineVisible(val);
                    handleUpdatePrivacy({ isOnlineVisible: val });
                  }}
                />
              </View>
              <View style={styles.switchRow}>
                <Text style={styles.switchLabel}>Read Receipts (Blue Ticks)</Text>
                <Switch
                  value={readReceiptsEnabled}
                  trackColor={{ true: palette.primaryColor.primary, false: palette.bgActive }}
                  onValueChange={(val) => {
                    setReadReceiptsEnabled(val);
                    handleUpdatePrivacy({ readReceiptsEnabled: val });
                  }}
                />
              </View>
            </View>

            <View style={styles.sectionCard}>
              <Text style={styles.subLabel}>Who Can Call Me</Text>
              <View style={styles.modeRow}>
                {(
                  [
                    { id: 'FRIENDS_ONLY', label: 'Friends Only' },
                    { id: 'NOBODY', label: 'Nobody' },
                  ] as const
                ).map((opt) => {
                  const active = callSettings.allowCallsFrom === opt.id;
                  return (
                    <TouchableOpacity
                      key={opt.id}
                      style={[
                        styles.modeBtn,
                        active && {
                          borderColor: palette.primaryColor.primary,
                          backgroundColor: `${palette.primaryColor.primary}1F`,
                        },
                      ]}
                      onPress={() => handleUpdateCallSettings({ allowCallsFrom: opt.id })}
                    >
                      <Text style={styles.modeBtnText}>{opt.label}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
              <Text style={[styles.helperHint, { marginTop: 6, marginBottom: 14 }]}>
                Enforced server-side before ringing any device.
              </Text>

              <View style={styles.switchRow}>
                <Text style={styles.switchLabel}>Allow Group Call Invites</Text>
                <Switch
                  value={callSettings.allowGroupInvites}
                  trackColor={{ true: palette.primaryColor.primary, false: palette.bgActive }}
                  onValueChange={(val) => handleUpdateCallSettings({ allowGroupInvites: val })}
                />
              </View>
              <View style={styles.switchRow}>
                <Text style={styles.switchLabel}>Low Data Calling Mode</Text>
                <Switch
                  value={callSettings.lowDataMode}
                  trackColor={{ true: palette.primaryColor.primary, false: palette.bgActive }}
                  onValueChange={(val) => handleUpdateCallSettings({ lowDataMode: val })}
                />
              </View>
            </View>

            <View style={[styles.sectionCard, { marginTop: 14 }]}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                <Languages color={palette.primaryColor.primary} size={18} />
                <Text style={styles.cardTitle}>Live Call Subtitles & Translation</Text>
              </View>
              <Text style={{ color: palette.textSecondary, fontSize: 12, marginBottom: 8 }}>
                100% free on-device speech recognition and offline ML Kit translation
              </Text>

              <View style={styles.switchRow}>
                <View style={{ flex: 1, paddingRight: 10 }}>
                  <Text style={styles.switchLabel}>Auto-Enable Call Subtitles</Text>
                  <Text style={{ color: palette.textSecondary, fontSize: 11 }}>
                    Start live translated captions automatically when a call connects
                  </Text>
                </View>
                <Switch
                  value={Boolean(callSettings.subtitlesEnabled)}
                  trackColor={{ true: palette.primaryColor.primary, false: palette.bgActive }}
                  onValueChange={(val) => handleUpdateCallSettings({ subtitlesEnabled: val })}
                />
              </View>

              <TouchableOpacity
                style={styles.langSelectorRow}
                onPress={() => setSubtitleLangModalMode('SPOKEN')}
              >
                <View>
                  <Text style={styles.switchLabel}>Language I Speak</Text>
                  <Text style={{ color: palette.textSecondary, fontSize: 11 }}>
                    For your voice captions sent to peer
                  </Text>
                </View>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                  <Text style={{ color: palette.primaryColor.primary, fontSize: 13, fontWeight: '600' }}>
                    {CALL_SUBTITLE_LANGUAGES.find((l) => l.bcp47 === (callSettings.spokenLanguage || 'en-US'))?.label ||
                      callSettings.spokenLanguage ||
                      'English (US)'}
                  </Text>
                  <ChevronRight color={palette.textSecondary} size={16} />
                </View>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.langSelectorRow}
                onPress={() => setSubtitleLangModalMode('SUBTITLE')}
              >
                <View>
                  <Text style={styles.switchLabel}>Translate Subtitles Into</Text>
                  <Text style={{ color: palette.textSecondary, fontSize: 11 }}>
                    Language you understand & read on screen
                  </Text>
                </View>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                  <Text style={{ color: palette.primaryColor.primary, fontSize: 13, fontWeight: '600' }}>
                    {CALL_SUBTITLE_LANGUAGES.find((l) => l.code === (callSettings.subtitleLanguage || 'en'))?.label ||
                      callSettings.subtitleLanguage ||
                      'English'}
                  </Text>
                  <ChevronRight color={palette.textSecondary} size={16} />
                </View>
              </TouchableOpacity>

              <View style={styles.switchRow}>
                <View style={{ flex: 1, paddingRight: 10 }}>
                  <Text style={styles.switchLabel}>Show Original + Translated</Text>
                  <Text style={{ color: palette.textSecondary, fontSize: 11 }}>
                    Display original phrase beneath translated subtitle
                  </Text>
                </View>
                <Switch
                  value={callSettings.showOriginalSubtitles ?? true}
                  trackColor={{ true: palette.primaryColor.primary, false: palette.bgActive }}
                  onValueChange={(val) => handleUpdateCallSettings({ showOriginalSubtitles: val })}
                />
              </View>

              <Text style={[styles.switchLabel, { marginTop: 14, marginBottom: 8 }]}>
                Subtitle Text Size
              </Text>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                {(['SMALL', 'MEDIUM', 'LARGE'] as SubtitleTextSize[]).map((sz) => {
                  const active = (callSettings.subtitleTextSize || 'MEDIUM') === sz;
                  return (
                    <TouchableOpacity
                      key={sz}
                      onPress={() => handleUpdateCallSettings({ subtitleTextSize: sz })}
                      style={[
                        styles.sizeChip,
                        active && {
                          backgroundColor: `${palette.primaryColor.primary}22`,
                          borderColor: palette.primaryColor.primary,
                        },
                      ]}
                    >
                      <Text
                        style={{
                          fontSize: 12,
                          fontWeight: '600',
                          color: active ? palette.primaryColor.primary : palette.textSecondary,
                        }}
                      >
                        {sz === 'SMALL' ? 'Small' : sz === 'LARGE' ? 'Large' : 'Medium'}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              {Platform.OS === 'android' && (
                <TouchableOpacity
                  onPress={handlePrepareOfflinePack}
                  disabled={mlkitPreparing}
                  style={[
                    styles.offlinePackBtn,
                    {
                      borderColor: mlkitReady ? '#22c55e' : palette.primaryColor.primary,
                      backgroundColor: mlkitReady
                        ? 'rgba(34, 197, 94, 0.12)'
                        : `${palette.primaryColor.primary}18`,
                    },
                  ]}
                >
                  {mlkitPreparing ? (
                    <ActivityIndicator size="small" color={palette.primaryColor.primary} />
                  ) : mlkitReady ? (
                    <CheckCircle2 color="#22c55e" size={16} />
                  ) : (
                    <Download color={palette.primaryColor.primary} size={16} />
                  )}
                  <Text
                    style={{
                      fontSize: 12,
                      fontWeight: '600',
                      color: mlkitReady ? '#22c55e' : palette.primaryColor.primary,
                    }}
                  >
                    {mlkitPreparing
                      ? 'Downloading On-Device ML Kit Model...'
                      : mlkitReady
                        ? 'Offline Translator Pack Ready on Device'
                        : 'Prepare Offline Translator Pack'}
                  </Text>
                </TouchableOpacity>
              )}
            </View>

            <View style={styles.card}>
              <View style={{ flex: 1 }}>
                <Text style={styles.cardTitle}>CONTACTS LIMIT</Text>
                <Text style={styles.cardValue}>
                  {user?.friendCount || 0} / {user?.maxFriends ?? MAX_FRIENDS_LIMIT} Friends
                </Text>
              </View>
            </View>
          </>
        )}

        {/* SUB-PAGE: NOTIFICATIONS */}
        {activePage === 'notifications' && (
          <View style={styles.sectionCard}>
            <View style={styles.sectionHeader}>
              <View style={styles.rowCenter}>
                <Bell color={palette.primaryColor.primary} size={16} />
                <Text style={[styles.cardTitle, { marginLeft: 8 }]}>NOTIFICATION PREFERENCES</Text>
              </View>
            </View>

            {!osGranted && (
              <View style={[styles.errorBanner, { borderColor: '#f59e0b', backgroundColor: 'rgba(245, 158, 11, 0.12)' }]}>
                <Text style={[styles.errorBannerText, { color: palette.textPrimary }]}>
                  {osDenied
                    ? 'OS notification permission is blocked on this device. Enable notifications in System Settings to receive calls and messages when closed.'
                    : 'Allow device notification permission so incoming calls and messages can alert you.'}
                </Text>
                <TouchableOpacity
                  onPress={() => {
                    if (osDenied) openOsSettings();
                    else void requestOsPermission();
                  }}
                  style={[styles.saveBtn, { backgroundColor: palette.primaryColor.primary, marginTop: 10, paddingVertical: 8 }]}
                >
                  <Text style={styles.saveBtnText}>
                    {osDenied ? 'Open OS Notification Settings' : 'Allow Notifications'}
                  </Text>
                </TouchableOpacity>
              </View>
            )}

            {Platform.OS === 'android' && !canFullScreenCalls && (
              <View style={[styles.errorBanner, { borderColor: palette.primaryColor.primary, backgroundColor: 'rgba(0, 168, 132, 0.12)' }]}>
                <Text style={[styles.errorBannerText, { color: palette.textPrimary }]}>
                  Lock-Screen Call Wakeup Off — allow Full-Screen Notifications so incoming calls ring over your lock screen like WhatsApp & Telegram.
                </Text>
                <TouchableOpacity
                  onPress={() => {
                    void NativeModules?.CallAudioBridge?.openFullScreenIntentSettings?.();
                  }}
                  style={[styles.saveBtn, { backgroundColor: palette.primaryColor.primary, marginTop: 10, paddingVertical: 8 }]}
                >
                  <Text style={styles.saveBtnText}>Enable Full-Screen Calls</Text>
                </TouchableOpacity>
              </View>
            )}

            <View style={styles.switchRow}>
              <Text style={styles.switchLabel}>All Notifications</Text>
              <Switch
                value={osGranted && masterNotif.enabled}
                disabled={!osGranted}
                trackColor={{ true: palette.primaryColor.primary, false: palette.bgActive }}
                onValueChange={(val) =>
                  void updateNotifPreferences([{ category: NotificationCategory.ALL, enabled: val }])
                }
              />
            </View>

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
                <View key={row.cat} style={styles.switchRow}>
                  <Text style={styles.switchLabel}>{row.label}</Text>
                  <Switch
                    value={osGranted && masterNotif.enabled && pref.enabled}
                    disabled={!osGranted || !masterNotif.enabled}
                    trackColor={{ true: palette.primaryColor.primary, false: palette.bgActive }}
                    onValueChange={(val) =>
                      void updateNotifPreferences([{ category: row.cat, enabled: val }])
                    }
                  />
                </View>
              );
            })}

            <View style={styles.switchRow}>
              <Text style={styles.switchLabel}>Notification Sound</Text>
              <Switch
                value={masterNotif.soundEnabled}
                trackColor={{ true: palette.primaryColor.primary, false: palette.bgActive }}
                onValueChange={(val) =>
                  void updateNotifPreferences([{ category: NotificationCategory.ALL, soundEnabled: val }])
                }
              />
            </View>

            <View style={styles.switchRow}>
              <Text style={styles.switchLabel}>Vibration</Text>
              <Switch
                value={masterNotif.vibrationEnabled}
                trackColor={{ true: palette.primaryColor.primary, false: palette.bgActive }}
                onValueChange={(val) =>
                  void updateNotifPreferences([{ category: NotificationCategory.ALL, vibrationEnabled: val }])
                }
              />
            </View>

            <View style={styles.switchRow}>
              <Text style={styles.switchLabel}>Show Notification Previews</Text>
              <Switch
                value={masterNotif.showPreview}
                trackColor={{ true: palette.primaryColor.primary, false: palette.bgActive }}
                onValueChange={(val) =>
                  void updateNotifPreferences([{ category: NotificationCategory.ALL, showPreview: val }])
                }
              />
            </View>

            <Text style={styles.subLabel}>Lock Screen Privacy</Text>
            <View style={styles.modeRow}>
              {(
                [
                  { id: 'SHOW_ALL', label: 'Show All' },
                  { id: 'HIDE_CONTENT', label: 'Hide Content' },
                  { id: 'HIDE_ALL', label: 'Private' },
                ] as const
              ).map((opt) => {
                const active = masterNotif.lockScreenPrivacy === opt.id;
                return (
                  <TouchableOpacity
                    key={opt.id}
                    style={[
                      styles.modeBtn,
                      active && {
                        borderColor: palette.primaryColor.primary,
                        backgroundColor: `${palette.primaryColor.primary}1F`,
                      },
                    ]}
                    onPress={() =>
                      void updateNotifPreferences([
                        { category: NotificationCategory.ALL, lockScreenPrivacy: opt.id },
                      ])
                    }
                  >
                    <Text style={styles.modeBtnText}>{opt.label}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
        )}

        {/* SUB-PAGE: LINKED E2EE DEVICES */}
        {activePage === 'devices' && (
          <View style={styles.sectionCard}>
            <View style={styles.sectionHeader}>
              <View style={styles.rowCenter}>
                <Smartphone color={palette.primaryColor.primary} size={16} />
                <Text style={[styles.cardTitle, { marginLeft: 8 }]}>
                  ACTIVE DEVICES ({activeDevices.length})
                </Text>
              </View>
            </View>
            {activeDevices.length === 0 ? (
              <Text style={styles.subLabel}>No active devices registered.</Text>
            ) : (
              activeDevices.map((d) => (
                <View key={d.deviceId} style={styles.deviceRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: palette.textPrimary, fontSize: 13, fontWeight: '600' }}>
                      {d.deviceName || d.platform || 'Device'}
                    </Text>
                    <Text style={{ color: palette.textSecondary, fontSize: 11 }}>
                      {d.platform} • {d.deviceId.slice(0, 14)}...
                    </Text>
                  </View>
                  <TouchableOpacity
                    style={styles.revokeBtn}
                    onPress={() => handleRevokeDevice(d.deviceId)}
                  >
                    <Trash2 color="#f87171" size={14} />
                    <Text style={{ color: '#f87171', fontSize: 12, fontWeight: '600' }}>Revoke</Text>
                  </TouchableOpacity>
                </View>
              ))
            )}
          </View>
        )}

        {/* SUB-PAGE: APP UPDATES (F-DROID STYLE NEON OTA) */}
        {activePage === 'updates' && (
          <>
            <View style={styles.sectionCard}>
              <View style={styles.sectionHeader}>
                <View style={styles.rowCenter}>
                  {updateAvailable ? (
                    <Download color="#10b981" size={18} />
                  ) : (
                    <CheckCircle2 color={palette.primaryColor.primary} size={18} />
                  )}
                  <Text style={[styles.cardTitle, { marginLeft: 8 }]}>
                    {updateAvailable ? 'UPDATE AVAILABLE' : 'VERSION STATUS'}
                  </Text>
                </View>
                {isMandatory && updateAvailable && (
                  <View
                    style={{
                      backgroundColor: 'rgba(239,68,68,0.16)',
                      paddingHorizontal: 8,
                      paddingVertical: 3,
                      borderRadius: 999,
                    }}
                  >
                    <Text style={{ color: '#ef4444', fontSize: 10, fontWeight: '700' }}>
                      REQUIRED
                    </Text>
                  </View>
                )}
              </View>

              <View
                style={{
                  flexDirection: 'row',
                  justifyContent: 'space-between',
                  gap: 10,
                  marginBottom: 14,
                }}
              >
                <View
                  style={{
                    flex: 1,
                    backgroundColor: palette.bgPanel,
                    borderRadius: 12,
                    padding: 12,
                    borderWidth: 1,
                    borderColor: palette.border,
                  }}
                >
                  <Text style={{ color: palette.textSecondary, fontSize: 11, fontWeight: '600' }}>
                    INSTALLED
                  </Text>
                  <Text
                    style={{
                      color: palette.textPrimary,
                      fontSize: 16,
                      fontWeight: '700',
                      marginTop: 2,
                    }}
                  >
                    v{installedVersion.versionName}
                  </Text>
                  <Text style={{ color: palette.textSecondary, fontSize: 11, marginTop: 2 }}>
                    Build {installedVersion.versionCode}
                  </Text>
                </View>

                <View
                  style={{
                    flex: 1,
                    backgroundColor: palette.bgPanel,
                    borderRadius: 12,
                    padding: 12,
                    borderWidth: 1,
                    borderColor: updateAvailable ? '#10b981' : palette.border,
                  }}
                >
                  <Text style={{ color: palette.textSecondary, fontSize: 11, fontWeight: '600' }}>
                    LATEST ON NEON
                  </Text>
                  <Text
                    style={{
                      color: updateAvailable ? '#10b981' : palette.textPrimary,
                      fontSize: 16,
                      fontWeight: '700',
                      marginTop: 2,
                    }}
                  >
                    {latestRelease
                      ? `v${latestRelease.versionName}`
                      : updateStatus === 'checking'
                        ? 'Checking...'
                        : updateStatus === 'error'
                          ? 'Offline'
                          : '—'}
                  </Text>
                  <Text style={{ color: palette.textSecondary, fontSize: 11, marginTop: 2 }}>
                    {latestRelease
                      ? `Build ${latestRelease.versionCode} • ${latestRelease.fileSizeLabel}`
                      : updateStatus === 'checking'
                        ? 'Querying Neon releases...'
                        : updateStatus === 'error'
                          ? 'Tap Check for Updates'
                          : 'Not published'}
                  </Text>
                </View>
              </View>

              {updateStatus === 'downloading' && (
                <View style={{ marginBottom: 14 }}>
                  <View
                    style={{
                      flexDirection: 'row',
                      justifyContent: 'space-between',
                      marginBottom: 6,
                    }}
                  >
                    <Text style={{ color: palette.textPrimary, fontSize: 12, fontWeight: '600' }}>
                      Downloading APK... {downloadProgress}%
                    </Text>
                    <Text style={{ color: palette.textSecondary, fontSize: 12 }}>
                      {(downloadedBytes / (1024 * 1024)).toFixed(1)} /{' '}
                      {(Math.max(totalBytes, downloadedBytes) / (1024 * 1024)).toFixed(1)} MB
                    </Text>
                  </View>
                  <View
                    style={{
                      height: 8,
                      borderRadius: 999,
                      backgroundColor: palette.bgPanel,
                      overflow: 'hidden',
                    }}
                  >
                    <View
                      style={{
                        width: `${downloadProgress}%`,
                        height: '100%',
                        backgroundColor: palette.primaryColor.primary,
                      }}
                    />
                  </View>
                </View>
              )}

              {updateStatus === 'verifying' && (
                <Text
                  style={{
                    color: palette.primaryColor.primary,
                    fontSize: 12,
                    fontWeight: '600',
                    marginBottom: 10,
                  }}
                >
                  Verifying SHA-256 package signature...
                </Text>
              )}

              {updateError && (
                <View
                  style={{
                    backgroundColor: 'rgba(239,68,68,0.12)',
                    padding: 10,
                    borderRadius: 10,
                    marginBottom: 12,
                  }}
                >
                  <Text style={{ color: '#ef4444', fontSize: 12 }}>{updateError}</Text>
                </View>
              )}

              <View style={{ flexDirection: 'row', gap: 10 }}>
                {updateStatus === 'downloading' ? (
                  <TouchableOpacity
                    style={[
                      styles.modeBtn,
                      { backgroundColor: 'rgba(239,68,68,0.14)', borderColor: '#ef4444' },
                    ]}
                    onPress={() => void cancelDownload()}
                  >
                    <X color="#ef4444" size={16} />
                    <Text style={[styles.modeBtnText, { color: '#ef4444' }]}>Cancel Download</Text>
                  </TouchableOpacity>
                ) : updateAvailable && latestRelease ? (
                  <TouchableOpacity
                    style={[
                      styles.modeBtn,
                      {
                        backgroundColor: palette.primaryColor.primary,
                        borderColor: palette.primaryColor.primary,
                      },
                    ]}
                    disabled={updateStatus === 'verifying' || updateStatus === 'installing'}
                    onPress={() =>
                      downloadedApkUri
                        ? void installDownloadedApk()
                        : void downloadAndInstall(latestRelease)
                    }
                  >
                    <Download color="#ffffff" size={16} />
                    <Text style={[styles.modeBtnText, { color: '#ffffff' }]}>
                      {downloadedApkUri
                        ? 'Install Downloaded APK'
                        : updateStatus === 'verifying'
                          ? 'Verifying APK...'
                          : updateStatus === 'awaiting_permission'
                            ? 'Allow & Install Update'
                            : 'Download & Install'}
                    </Text>
                  </TouchableOpacity>
                ) : null}

                <TouchableOpacity
                  style={styles.modeBtn}
                  disabled={updateStatus === 'checking' || updateStatus === 'downloading'}
                  onPress={() => void checkForUpdates({ manual: true })}
                >
                  {updateStatus === 'checking' ? (
                    <ActivityIndicator size="small" color={palette.primaryColor.primary} />
                  ) : (
                    <RefreshCw color={palette.textPrimary} size={15} />
                  )}
                  <Text style={styles.modeBtnText}>
                    {updateStatus === 'checking' ? 'Checking...' : 'Check for Updates'}
                  </Text>
                </TouchableOpacity>
              </View>

              {lastCheckedAt && (
                <Text
                  style={{
                    color: palette.textSecondary,
                    fontSize: 11,
                    marginTop: 10,
                    textAlign: 'center',
                  }}
                >
                  Last checked {new Date(lastCheckedAt).toLocaleString()}
                </Text>
              )}
            </View>

            {latestRelease && (
              <View style={styles.sectionCard}>
                <View style={styles.sectionHeader}>
                  <View style={styles.rowCenter}>
                    <Sparkles color={palette.primaryColor.primary} size={16} />
                    <Text style={[styles.cardTitle, { marginLeft: 8 }]}>
                      {latestRelease.releaseTitle || `WHAT'S NEW IN v${latestRelease.versionName}`}
                    </Text>
                  </View>
                </View>

                {latestRelease.releaseNotes ? (
                  <Text
                    style={{
                      color: palette.textSecondary,
                      fontSize: 13,
                      lineHeight: 19,
                      marginBottom: 12,
                    }}
                  >
                    {latestRelease.releaseNotes}
                  </Text>
                ) : null}

                {latestRelease.features.length > 0 && (
                  <View style={{ marginBottom: 12 }}>
                    <Text
                      style={{
                        color: palette.primaryColor.primary,
                        fontSize: 11,
                        fontWeight: '700',
                        letterSpacing: 0.6,
                        marginBottom: 6,
                      }}
                    >
                      NEW FEATURES
                    </Text>
                    {latestRelease.features.map((feat, i) => (
                      <View
                        key={`feat-${i}`}
                        style={{ flexDirection: 'row', gap: 8, marginBottom: 5, alignItems: 'flex-start' }}
                      >
                        <CheckCircle2 color="#10b981" size={14} style={{ marginTop: 2 }} />
                        <Text style={{ color: palette.textPrimary, fontSize: 13, flex: 1 }}>
                          {feat}
                        </Text>
                      </View>
                    ))}
                  </View>
                )}

                {latestRelease.fixes.length > 0 && (
                  <View style={{ marginBottom: 12 }}>
                    <Text
                      style={{
                        color: '#f59e0b',
                        fontSize: 11,
                        fontWeight: '700',
                        letterSpacing: 0.6,
                        marginBottom: 6,
                      }}
                    >
                      BUG FIXES & IMPROVEMENTS
                    </Text>
                    {latestRelease.fixes.map((fix, i) => (
                      <View
                        key={`fix-${i}`}
                        style={{ flexDirection: 'row', gap: 8, marginBottom: 5, alignItems: 'flex-start' }}
                      >
                        <Wrench color="#f59e0b" size={14} style={{ marginTop: 2 }} />
                        <Text style={{ color: palette.textPrimary, fontSize: 13, flex: 1 }}>
                          {fix}
                        </Text>
                      </View>
                    ))}
                  </View>
                )}

                {latestRelease.sha256 ? (
                  <View
                    style={{
                      backgroundColor: palette.bgPanel,
                      padding: 10,
                      borderRadius: 10,
                      borderWidth: 1,
                      borderColor: palette.border,
                    }}
                  >
                    <View style={[styles.rowCenter, { marginBottom: 4, gap: 6 }]}>
                      <ShieldCheck color="#10b981" size={14} />
                      <Text style={{ color: palette.textSecondary, fontSize: 11, fontWeight: '600' }}>
                        F-Droid Verified SHA-256 Checksum
                      </Text>
                    </View>
                    <Text
                      selectable
                      style={{
                        color: palette.textSecondary,
                        fontSize: 10,
                        fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
                      }}
                    >
                      {latestRelease.sha256}
                    </Text>
                  </View>
                ) : null}
              </View>
            )}

            {releaseHistory.length > 1 && (
              <View style={styles.sectionCard}>
                <Text style={[styles.cardTitle, { marginBottom: 10 }]}>RELEASE HISTORY</Text>
                {releaseHistory.map((rel, idx) => (
                  <View
                    key={rel.id || `rel-${rel.versionCode}`}
                    style={{
                      paddingVertical: 10,
                      borderTopWidth: idx === 0 ? 0 : 0.5,
                      borderTopColor: palette.border,
                    }}
                  >
                    <View
                      style={{
                        flexDirection: 'row',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                      }}
                    >
                      <Text style={{ color: palette.textPrimary, fontSize: 13, fontWeight: '700' }}>
                        v{rel.versionName} (Build {rel.versionCode})
                      </Text>
                      <Text style={{ color: palette.textSecondary, fontSize: 11 }}>
                        {rel.fileSizeLabel} •{' '}
                        {new Date(rel.publishedAt || rel.updatedAt || Date.now()).toLocaleDateString()}
                      </Text>
                    </View>
                    {rel.releaseTitle ? (
                      <Text style={{ color: palette.textSecondary, fontSize: 12, marginTop: 2 }}>
                        {rel.releaseTitle}
                      </Text>
                    ) : null}
                  </View>
                ))}
              </View>
            )}
          </>
        )}

        {/* SUB-PAGE: ACCOUNT & SECURITY */}
        {activePage === 'account' && (
          <>
            <TouchableOpacity style={styles.logoutBtn} onPress={logout}>
              <LogOut color="#ef4444" size={18} />
              <Text style={styles.logoutBtnText}>Log out</Text>
            </TouchableOpacity>

            <View style={styles.dangerZone}>
              <Text style={styles.dangerTitle}>DELETE ACCOUNT</Text>
              <Text style={styles.dangerDesc}>
                Permanently erase all messages, friendships, sessions, media, and records. Data cannot be
                recovered.
              </Text>
              <TouchableOpacity style={styles.deleteBtn} onPress={handleRequestDeletion}>
                <Text style={styles.deleteBtnText}>Delete My Account</Text>
              </TouchableOpacity>
            </View>
          </>
        )}
      </ScrollView>

      {/* Avatar Crop & Position Modal */}
      {cropTarget && (
        <AvatarCropModal
          visible={Boolean(cropTarget)}
          imageUri={cropTarget.uri}
          imageWidth={cropTarget.width}
          imageHeight={cropTarget.height}
          palette={palette}
          onCancel={() => setCropTarget(null)}
          onSave={handleSaveCroppedAvatar}
        />
      )}

      {/* Master Deletion Modal */}
      <Modal visible={showDeleteModal} transparent animationType="slide">
        <View style={styles.modalBg}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Confirm Account Deletion</Text>
            <Text style={styles.modalSubtitle}>
              Enter 6-digit code sent to {user?.phoneNumber} and exact confirmation phrase.
            </Text>

            {devOtp && (
              <View style={styles.devOtpBanner}>
                <Text style={styles.devOtpText}>Dev OTP: {devOtp}</Text>
              </View>
            )}

            <TextInput
              style={styles.modalInput}
              value={deletionOtp}
              onChangeText={setDeletionOtp}
              placeholder="6-Digit OTP"
              placeholderTextColor={palette.textSecondary}
              keyboardType="number-pad"
            />

            <Text style={styles.phraseLabel}>Type: {ACCOUNT_DELETION_CONFIRM_PHRASE}</Text>
            <TextInput
              style={styles.modalInput}
              value={confirmPhrase}
              onChangeText={setConfirmPhrase}
              placeholder={ACCOUNT_DELETION_CONFIRM_PHRASE}
              placeholderTextColor={palette.textSecondary}
            />

            <View style={styles.modalActions}>
              <TouchableOpacity
                style={styles.cancelBtn}
                onPress={() => setShowDeleteModal(false)}
              >
                <Text style={styles.cancelBtnText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.confirmDeleteBtn}
                disabled={loading}
                onPress={handleExecuteDeletion}
              >
                <Text style={styles.confirmDeleteText}>
                  {loading ? 'Deleting...' : 'Confirm'}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      <Modal
        visible={subtitleLangModalMode !== null}
        transparent
        animationType="slide"
        onRequestClose={() => setSubtitleLangModalMode(null)}
      >
        <View style={styles.modalBg}>
          <View style={[styles.modalCard, { maxHeight: '75%' }]}>
            <View
              style={{
                flexDirection: 'row',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: 12,
              }}
            >
              <Text style={styles.modalTitle}>
                {subtitleLangModalMode === 'SPOKEN'
                  ? 'Select Spoken Language'
                  : 'Translate Subtitles Into'}
              </Text>
              <TouchableOpacity onPress={() => setSubtitleLangModalMode(null)}>
                <X color={palette.textSecondary} size={22} />
              </TouchableOpacity>
            </View>
            <ScrollView style={{ maxHeight: 380 }}>
              {CALL_SUBTITLE_LANGUAGES.map((lang) => {
                const isSelected =
                  subtitleLangModalMode === 'SPOKEN'
                    ? (callSettings.spokenLanguage || 'en-US') === lang.bcp47
                    : (callSettings.subtitleLanguage || 'en') === lang.code;
                return (
                  <TouchableOpacity
                    key={`${lang.code}-${lang.bcp47}`}
                    onPress={() => {
                      if (subtitleLangModalMode === 'SPOKEN') {
                        void handleUpdateCallSettings({ spokenLanguage: lang.bcp47 });
                      } else {
                        void handleUpdateCallSettings({ subtitleLanguage: lang.code });
                      }
                      setSubtitleLangModalMode(null);
                    }}
                    style={[
                      styles.langOptionItem,
                      isSelected && { backgroundColor: `${palette.primaryColor.primary}20` },
                    ]}
                  >
                    <View>
                      <Text style={{ color: palette.textPrimary, fontSize: 14, fontWeight: '600' }}>
                        {lang.label}
                      </Text>
                      <Text style={{ color: palette.textSecondary, fontSize: 12 }}>
                        {lang.nativeLabel}
                      </Text>
                    </View>
                    {isSelected && <Check color={palette.primaryColor.primary} size={18} />}
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: palette.bgPanel },
    subHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      paddingHorizontal: 14,
      paddingVertical: 12,
      backgroundColor: palette.bgHeader,
      borderBottomWidth: 0.5,
      borderBottomColor: palette.border,
    },
    backBtn: {
      padding: 4,
    },
    subHeaderTitle: {
      color: palette.textPrimary,
      fontSize: 17,
      fontWeight: '600',
    },
    container: { flex: 1, backgroundColor: palette.bgPanel },
    scrollContent: { padding: 16, paddingBottom: 40 },
    card: {
      backgroundColor: palette.bgHeader,
      padding: 16,
      borderRadius: 20,
      borderWidth: 0.5,
      borderColor: palette.border,
      marginBottom: 14,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 14,
    },
    menuList: {
      backgroundColor: palette.bgHeader,
      borderRadius: 20,
      borderWidth: 0.5,
      borderColor: palette.border,
      overflow: 'hidden',
    },
    menuRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 14,
      paddingHorizontal: 14,
      paddingVertical: 14,
    },
    menuRowBorder: {
      borderBottomWidth: 0.5,
      borderBottomColor: palette.border,
    },
    menuIconWrap: {
      width: 40,
      height: 40,
      borderRadius: 12,
      alignItems: 'center',
      justifyContent: 'center',
    },
    menuTitle: {
      color: palette.textPrimary,
      fontSize: 15,
      fontWeight: '600',
    },
    menuSubtitle: {
      color: palette.textSecondary,
      fontSize: 12,
      marginTop: 2,
    },
    profileBanner: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 14,
      paddingBottom: 14,
      marginBottom: 14,
      borderBottomWidth: 0.5,
      borderBottomColor: palette.border,
    },
    sectionCard: {
      backgroundColor: palette.bgHeader,
      padding: 16,
      borderRadius: 20,
      borderWidth: 0.5,
      borderColor: palette.border,
      marginBottom: 14,
    },
    sectionHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 10,
    },
    rowCenter: { flexDirection: 'row', alignItems: 'center' },
    savedBadge: { fontSize: 12, fontWeight: '600' },
    subLabel: {
      color: palette.textSecondary,
      fontSize: 12,
      fontWeight: '500',
      marginBottom: 8,
    },
    modeRow: { flexDirection: 'row', gap: 10 },
    modeBtn: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      paddingVertical: 10,
      borderRadius: 10,
      backgroundColor: palette.bgPanel,
      borderWidth: 1,
      borderColor: palette.border,
    },
    modeBtnText: { color: palette.textPrimary, fontSize: 13, fontWeight: '600' },
    swatchGrid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 8,
    },
    swatchChip: {
      width: '48%',
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      paddingHorizontal: 10,
      paddingVertical: 8,
      borderRadius: 10,
      backgroundColor: palette.bgPanel,
      borderWidth: 1,
      borderColor: palette.border,
    },
    swatchDot: {
      width: 20,
      height: 20,
      borderRadius: 10,
      alignItems: 'center',
      justifyContent: 'center',
    },
    swatchLabel: { color: palette.textPrimary, fontSize: 12, fontWeight: '500', flex: 1 },
    avatar: {
      width: 52,
      height: 52,
      borderRadius: 26,
      backgroundColor: '#6b7c85',
      justifyContent: 'center',
      alignItems: 'center',
      overflow: 'hidden',
    },
    avatarImg: {
      width: 52,
      height: 52,
      borderRadius: 26,
    },
    avatarWrap: {
      position: 'relative',
    },
    avatarLarge: {
      width: 64,
      height: 64,
      borderRadius: 32,
      backgroundColor: '#6b7c85',
      justifyContent: 'center',
      alignItems: 'center',
      overflow: 'hidden',
    },
    avatarLargeImg: {
      width: 64,
      height: 64,
      borderRadius: 32,
    },
    cameraBadge: {
      position: 'absolute',
      bottom: -2,
      right: -2,
      width: 24,
      height: 24,
      borderRadius: 12,
      borderWidth: 2,
      alignItems: 'center',
      justifyContent: 'center',
    },
    photoActionsRow: {
      flexDirection: 'row',
      gap: 14,
      marginTop: 6,
    },
    photoActionText: {
      fontSize: 12,
      fontWeight: '600',
    },
    errorBanner: {
      backgroundColor: 'rgba(239, 68, 68, 0.14)',
      borderColor: 'rgba(239, 68, 68, 0.35)',
      borderWidth: 0.5,
      borderRadius: 8,
      padding: 10,
      marginBottom: 12,
    },
    errorBannerText: {
      color: '#ef4444',
      fontSize: 12,
    },
    usernameInputWrap: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: palette.bgPanel,
      borderWidth: 0.5,
      borderColor: palette.border,
      borderRadius: 8,
      paddingHorizontal: 12,
      marginBottom: 4,
    },
    atPrefix: {
      color: palette.textSecondary,
      fontSize: 14,
      marginRight: 4,
    },
    usernameInput: {
      flex: 1,
      paddingVertical: 12,
      color: palette.textPrimary,
      fontSize: 14,
    },
    helperHint: {
      color: palette.textSecondary,
      fontSize: 11,
      marginBottom: 12,
    },
    avatarText: {
      color: '#ffffff',
      fontSize: 22,
      fontWeight: 'bold',
    },
    name: { color: palette.textPrimary, fontSize: 17, fontWeight: '500' },
    username: { color: palette.textSecondary, fontSize: 13, marginTop: 1 },
    phone: { color: palette.primaryColor.primary, fontSize: 13, fontFamily: 'monospace', marginTop: 3 },
    cardTitle: { color: palette.textSecondary, fontSize: 11, fontWeight: 'bold', letterSpacing: 0.5 },
    cardValue: { color: palette.textPrimary, fontSize: 15, fontWeight: '500', marginTop: 4 },
    logoutBtn: {
      backgroundColor: palette.bgHeader,
      paddingVertical: 14,
      borderRadius: 12,
      flexDirection: 'row',
      gap: 8,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: 20,
      borderWidth: 0.5,
      borderColor: palette.border,
    },
    logoutBtnText: { color: '#ef4444', fontWeight: '600', fontSize: 15 },
    dangerZone: {
      backgroundColor: 'rgba(239, 68, 68, 0.08)',
      borderColor: 'rgba(239, 68, 68, 0.25)',
      borderWidth: 0.5,
      padding: 16,
      borderRadius: 14,
      marginBottom: 40,
    },
    dangerTitle: { color: '#ef4444', fontSize: 11, fontWeight: 'bold', letterSpacing: 0.5 },
    dangerDesc: { color: palette.textSecondary, fontSize: 12, marginTop: 4, marginBottom: 14, lineHeight: 18 },
    deleteBtn: {
      backgroundColor: '#ef4444',
      paddingVertical: 12,
      borderRadius: 10,
      alignItems: 'center',
    },
    deleteBtnText: { color: '#ffffff', fontWeight: 'bold', fontSize: 13 },
    modalBg: {
      flex: 1,
      backgroundColor: 'rgba(0,0,0,0.8)',
      justifyContent: 'center',
      padding: 20,
    },
    modalCard: {
      backgroundColor: palette.bgHeader,
      padding: 20,
      borderRadius: 16,
      borderWidth: 0.5,
      borderColor: palette.border,
    },
    modalTitle: { color: palette.textPrimary, fontSize: 17, fontWeight: '600', textAlign: 'center' },
    modalSubtitle: { color: palette.textSecondary, fontSize: 12, textAlign: 'center', marginVertical: 8 },
    devOtpBanner: {
      backgroundColor: `${palette.primaryColor.primary}1F`,
      padding: 8,
      borderRadius: 8,
      marginBottom: 10,
    },
    devOtpText: { color: palette.primaryColor.primary, fontSize: 12, textAlign: 'center', fontWeight: 'bold' },
    modalInput: {
      backgroundColor: palette.bgPanel,
      borderWidth: 0.5,
      borderColor: palette.border,
      borderRadius: 8,
      padding: 12,
      color: palette.textPrimary,
      marginBottom: 12,
    },
    phraseLabel: { color: '#ef4444', fontSize: 11, marginBottom: 4, fontWeight: 'bold' },
    modalActions: { flexDirection: 'row', gap: 10, marginTop: 8 },
    cancelBtn: {
      flex: 1,
      backgroundColor: palette.bgActive,
      paddingVertical: 12,
      borderRadius: 8,
      alignItems: 'center',
    },
    cancelBtnText: { color: palette.textSecondary, fontWeight: '600', fontSize: 13 },
    confirmDeleteBtn: {
      flex: 1,
      backgroundColor: '#ef4444',
      paddingVertical: 12,
      borderRadius: 8,
      alignItems: 'center',
    },
    confirmDeleteText: { color: '#ffffff', fontWeight: 'bold', fontSize: 13 },
    saveBtn: {
      paddingVertical: 11,
      borderRadius: 10,
      alignItems: 'center',
      marginTop: 2,
    },
    saveBtnText: { color: '#ffffff', fontWeight: '600', fontSize: 13 },
    switchRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginTop: 12,
    },
    switchLabel: { color: palette.textPrimary, fontSize: 14 },
    deviceRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingVertical: 8,
      borderBottomWidth: 0.5,
      borderBottomColor: palette.border,
    },
    revokeBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: 8,
      backgroundColor: 'rgba(239, 68, 68, 0.12)',
    },
    langSelectorRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingVertical: 11,
      borderBottomWidth: 0.5,
      borderBottomColor: palette.border,
    },
    sizeChip: {
      flex: 1,
      paddingVertical: 8,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: palette.border,
      backgroundColor: palette.bgPanel,
      alignItems: 'center',
    },
    offlinePackBtn: {
      marginTop: 12,
      paddingVertical: 10,
      paddingHorizontal: 12,
      borderRadius: 10,
      borderWidth: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
    },
    langOptionItem: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingVertical: 12,
      paddingHorizontal: 12,
      borderRadius: 10,
      marginBottom: 4,
    },
  });
