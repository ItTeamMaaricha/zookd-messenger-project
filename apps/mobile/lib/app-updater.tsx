import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AppState, NativeModules, Platform } from 'react-native';
import Constants from 'expo-constants';
import * as FileSystem from 'expo-file-system';
import * as Notifications from 'expo-notifications';
import * as SecureStore from 'expo-secure-store';
import {
  AppReleaseInfo,
  AppUpdateCheckResult,
  NotificationType,
  SOCKET_EVENTS,
  User,
} from '@messenger/shared';
import { RESOLVED_API_URL, socketManager } from './app-services';
import { showAlert } from './alert';

const HOSTED_FALLBACK_API_URL = 'https://zookd-messenger-api.onrender.com/api/v1';

function isLocalUrl(url: string): boolean {
  return /localhost|127\.0\.0\.1|10\.0\.2\.2/i.test(url);
}

async function fetchJsonWithTimeout<T>(url: string, timeoutMs = 25000): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    const text = await res.text();
    let json: any = null;
    try {
      json = JSON.parse(text);
    } catch {
      throw new Error(`Unexpected response from server (HTTP ${res.status})`);
    }
    if (!res.ok) {
      throw new Error(json?.message || `Server returned HTTP ${res.status}`);
    }
    return json as T;
  } finally {
    clearTimeout(timer);
  }
}

function askPermissionConfirm(
  title: string,
  message: string,
  confirmText = 'Open Settings',
  cancelText = 'Cancel'
): Promise<boolean> {
  return new Promise((resolve) => {
    showAlert(title, message, [
      { text: cancelText, style: 'cancel', onPress: () => resolve(false) },
      { text: confirmText, onPress: () => resolve(true) },
    ]);
  });
}

export interface InstalledAndroidVersion {
  packageName: string;
  versionName: string;
  versionCode: number;
}

export type UpdateFlowStatus =
  | 'idle'
  | 'checking'
  | 'downloading'
  | 'verifying'
  | 'awaiting_permission'
  | 'installing'
  | 'ready'
  | 'error';

interface AppUpdaterContextValue {
  isAndroid: boolean;
  nativeSupported: boolean;
  installedVersion: InstalledAndroidVersion;
  latestRelease: AppReleaseInfo | null;
  releaseHistory: AppReleaseInfo[];
  updateAvailable: boolean;
  isMandatory: boolean;
  status: UpdateFlowStatus;
  downloadProgress: number;
  downloadedBytes: number;
  totalBytes: number;
  downloadedApkUri: string | null;
  lastCheckedAt: string | null;
  errorMessage: string | null;
  checkForUpdates: (options?: { manual?: boolean }) => Promise<void>;
  downloadAndInstall: (release?: AppReleaseInfo | null) => Promise<void>;
  installDownloadedApk: () => Promise<void>;
  cancelDownload: () => Promise<void>;
  openUnknownSourcesSettings: () => Promise<void>;
}

const NOTIFIED_VERSION_KEY = 'zookd_last_notified_release_code';

interface ApkUpdaterNative {
  getInstalledVersion(): Promise<InstalledAndroidVersion>;
  canRequestPackageInstalls(): Promise<boolean>;
  openUnknownAppSourcesSettings(): Promise<boolean>;
  computeFileSha256(uriOrPath: string): Promise<string>;
  installApk(uriOrPath: string): Promise<boolean>;
}

const apkUpdaterNative = NativeModules.ApkUpdater as ApkUpdaterNative | undefined;

const DEFAULT_INSTALLED_VERSION: InstalledAndroidVersion = {
  packageName: 'com.zookd.messenger',
  versionName: Constants.expoConfig?.version || '1.1.0',
  versionCode: Number((Constants.expoConfig?.android as any)?.versionCode || 2),
};

const AppUpdaterContext = createContext<AppUpdaterContextValue | undefined>(undefined);

async function getStoredNotifiedCode(): Promise<number> {
  try {
    if (Platform.OS === 'web') {
      const val =
        typeof localStorage !== 'undefined' ? localStorage.getItem(NOTIFIED_VERSION_KEY) : null;
      return val ? Number(val) : 0;
    }
    const val = await SecureStore.getItemAsync(NOTIFIED_VERSION_KEY);
    return val ? Number(val) : 0;
  } catch {
    return 0;
  }
}

async function setStoredNotifiedCode(code: number): Promise<void> {
  try {
    if (Platform.OS === 'web') {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(NOTIFIED_VERSION_KEY, String(code));
      }
      return;
    }
    await SecureStore.setItemAsync(NOTIFIED_VERSION_KEY, String(code));
  } catch {}
}

export const AppUpdateProvider: React.FC<{
  user: User | null;
  children: React.ReactNode;
}> = ({ user, children }) => {
  const isAndroid = Platform.OS === 'android';
  const nativeSupported = Boolean(isAndroid && apkUpdaterNative);

  const [installedVersion, setInstalledVersion] =
    useState<InstalledAndroidVersion>(DEFAULT_INSTALLED_VERSION);
  const [latestRelease, setLatestRelease] = useState<AppReleaseInfo | null>(null);
  const [releaseHistory, setReleaseHistory] = useState<AppReleaseInfo[]>([]);
  const [updateAvailable, setUpdateAvailable] = useState(false);
  const [isMandatory, setIsMandatory] = useState(false);
  const [status, setStatus] = useState<UpdateFlowStatus>('idle');
  const [downloadProgress, setDownloadProgress] = useState(0);
  const [downloadedBytes, setDownloadedBytes] = useState(0);
  const [totalBytes, setTotalBytes] = useState(0);
  const [downloadedApkUri, setDownloadedApkUri] = useState<string | null>(null);
  const [lastCheckedAt, setLastCheckedAt] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const downloadResumableRef = useRef<FileSystem.DownloadResumable | null>(null);
  const lastCheckTimestampRef = useRef<number>(0);
  const checkingRef = useRef<boolean>(false);
  const hasInitialCheckRef = useRef<boolean>(false);
  const activeApiBaseRef = useRef<string>(RESOLVED_API_URL.replace(/\/+$/, ''));

  const readInstalledVersion = useCallback(async (): Promise<InstalledAndroidVersion> => {
    if (apkUpdaterNative && Platform.OS === 'android') {
      try {
        const info = await apkUpdaterNative.getInstalledVersion();
        const normalized: InstalledAndroidVersion = {
          packageName: info.packageName || 'com.zookd.messenger',
          versionName: info.versionName || DEFAULT_INSTALLED_VERSION.versionName,
          versionCode: Math.max(1, Math.floor(Number(info.versionCode) || 1)),
        };
        setInstalledVersion(normalized);
        return normalized;
      } catch {
        // Fallback below
      }
    }
    setInstalledVersion(DEFAULT_INSTALLED_VERSION);
    return DEFAULT_INSTALLED_VERSION;
  }, []);

  const notifyIfNewer = useCallback(
    async (release: AppReleaseInfo, currentCode: number) => {
      if (Platform.OS === 'web') return;
      if (release.versionCode <= currentCode) return;

      const lastNotified = await getStoredNotifiedCode();
      if (lastNotified >= release.versionCode) return;

      await setStoredNotifiedCode(release.versionCode);
      const summary =
        release.features[0] ||
        release.fixes[0] ||
        release.releaseNotes ||
        'Tap to view new features and install.';
      const releaseId = release.id || `v${release.versionCode}`;

      await Notifications.scheduleNotificationAsync({
        content: {
          title: `Update Available: Zookd v${release.versionName}`,
          body: `${release.releaseTitle || `Build ${release.versionCode}`} — ${summary}`,
          sound: 'default',
          data: {
            type: NotificationType.APP_UPDATE,
            releaseId,
            versionName: release.versionName,
            versionCode: release.versionCode,
          },
        },
        trigger: null,
      }).catch(() => {});
    },
    []
  );

  const queryReleasesEndpoint = useCallback(
    async (currentVersionCode: number): Promise<{
      baseUsed: string;
      checkRes: { success: boolean; data?: AppUpdateCheckResult; message?: string };
      historyRes: { success: boolean; data?: AppReleaseInfo[] } | null;
    }> => {
      const primaryBase = RESOLVED_API_URL.replace(/\/+$/, '');
      const candidates = [primaryBase];
      if (isLocalUrl(primaryBase)) {
        candidates.push(HOSTED_FALLBACK_API_URL);
      }

      let lastErr: any = null;
      for (const base of candidates) {
        for (let attempt = 1; attempt <= 2; attempt++) {
          try {
            const timeoutMs = isLocalUrl(base) ? 6000 : 50000;
            const [checkRes, historyRes] = await Promise.all([
              fetchJsonWithTimeout<{ success: boolean; data?: AppUpdateCheckResult; message?: string }>(
                `${base}/releases/apk/check?versionCode=${encodeURIComponent(String(currentVersionCode))}`,
                timeoutMs
              ),
              fetchJsonWithTimeout<{ success: boolean; data?: AppReleaseInfo[] }>(
                `${base}/releases/apk/history?limit=15`,
                timeoutMs
              ).catch(() => null),
            ]);
            return { baseUsed: base, checkRes, historyRes };
          } catch (err: any) {
            lastErr = err;
            // Do not wait long before falling back away from unreachable local backend
            if (isLocalUrl(base)) break;
            if (attempt < 2) {
              await new Promise((r) => setTimeout(r, 1200));
            }
          }
        }
      }
      throw lastErr || new Error('Unable to reach update server');
    },
    []
  );

  const checkForUpdates = useCallback(
    async (options?: { manual?: boolean }) => {
      if (checkingRef.current) return;
      checkingRef.current = true;
      setErrorMessage(null);
      setStatus('checking');

      try {
        const current = await readInstalledVersion();
        const { baseUsed, checkRes, historyRes } = await queryReleasesEndpoint(current.versionCode);
        activeApiBaseRef.current = baseUsed;

        if (!checkRes?.success || !checkRes.data) {
          throw new Error(checkRes?.message || 'Unable to inspect release metadata');
        }

        const {
          updateAvailable: hasUpdate,
          isMandatory: mandatory,
          latestRelease: latest,
        } = checkRes.data;
        setLatestRelease(latest);
        setUpdateAvailable(Boolean(hasUpdate));
        setIsMandatory(Boolean(mandatory ?? (hasUpdate && latest?.isMandatory)));
        setLastCheckedAt(new Date().toISOString());
        lastCheckTimestampRef.current = Date.now();

        if (hasUpdate && latest) {
          void notifyIfNewer(latest, current.versionCode);
        }

        if (historyRes?.success && Array.isArray(historyRes.data)) {
          setReleaseHistory(historyRes.data);
        }

        setStatus('idle');
      } catch (err: any) {
        const raw = err?.message || 'Network request failed';
        const friendly =
          err?.name === 'AbortError'
            ? 'Update check timed out while waking up the server. Tap Check for Updates to retry.'
            : /network|fetch|connect/i.test(raw)
              ? 'Could not reach the update server. Check your internet connection and tap Check for Updates.'
              : raw;
        setErrorMessage(friendly);
        setStatus('error');
        if (options?.manual) {
          showAlert('Update Check Failed', friendly);
        }
      } finally {
        checkingRef.current = false;
      }
    },
    [notifyIfNewer, queryReleasesEndpoint, readInstalledVersion]
  );

  const installDownloadedApk = useCallback(async () => {
    if (!downloadedApkUri) return;
    if (!apkUpdaterNative) {
      showAlert(
        'Native Updater Unavailable',
        'In-app APK installation requires an installed Android APK build (not Expo Go or Web).'
      );
      return;
    }

    try {
      const allowed = await apkUpdaterNative.canRequestPackageInstalls();
      if (!allowed) {
        setStatus('awaiting_permission');
        const confirmed = await askPermissionConfirm(
          'Allow App Updates',
          'To update Zookd Messenger directly like F-Droid, enable "Allow from this source" in Android settings, then tap Install again.',
          'Open Settings',
          'Later'
        );
        if (confirmed) {
          await apkUpdaterNative.openUnknownAppSourcesSettings();
        }
        return;
      }

      setStatus('installing');
      await apkUpdaterNative.installApk(downloadedApkUri);
      setStatus('ready');
    } catch (err: any) {
      const msg = err?.message || 'Failed to launch Android package installer';
      setErrorMessage(msg);
      setStatus('error');
      showAlert('Install Error', msg);
    }
  }, [downloadedApkUri]);

  const openUnknownSourcesSettings = useCallback(async () => {
    if (!apkUpdaterNative) return;
    await apkUpdaterNative.openUnknownAppSourcesSettings().catch(() => {});
  }, []);

  const cancelDownload = useCallback(async () => {
    try {
      if (downloadResumableRef.current) {
        await downloadResumableRef.current.pauseAsync();
        downloadResumableRef.current = null;
      }
    } catch {}
    setStatus('idle');
    setDownloadProgress(0);
    setDownloadedBytes(0);
  }, []);

  const downloadAndInstall = useCallback(
    async (targetRelease?: AppReleaseInfo | null) => {
      const release = targetRelease || latestRelease;
      if (!release) {
        await checkForUpdates({ manual: true });
        return;
      }
      if (!isAndroid) {
        showAlert('Android Only', 'Automatic APK self-updating is only supported on Android.');
        return;
      }
      if (!apkUpdaterNative) {
        showAlert(
          'Native Build Required',
          'Self-update installation requires the native Android APK build rather than Expo Go.'
        );
        return;
      }

      setErrorMessage(null);

      try {
        const canInstall = await apkUpdaterNative.canRequestPackageInstalls();
        if (!canInstall) {
          setStatus('awaiting_permission');
          const confirmed = await askPermissionConfirm(
            'Install Permission Needed',
            'Zookd Messenger needs Android permission to install updates directly (just like F-Droid). Open Settings to enable "Allow from this source"?',
            'Open Settings',
            'Cancel'
          );
          if (confirmed) {
            await apkUpdaterNative.openUnknownAppSourcesSettings();
          }
          return;
        }

        const cacheDir = FileSystem.cacheDirectory;
        if (!cacheDir) {
          throw new Error('Device cache directory is unavailable');
        }

        try {
          const cachedFiles = await FileSystem.readDirectoryAsync(cacheDir);
          for (const fname of cachedFiles) {
            if (fname.startsWith('zookd-update-') && fname.endsWith('.apk')) {
              await FileSystem.deleteAsync(`${cacheDir}${fname}`, { idempotent: true });
            }
          }
        } catch {}

        // Refresh presigned URL right before downloading
        let downloadUrl = release.downloadUrl || '';
        try {
          const { baseUsed, checkRes } = await queryReleasesEndpoint(installedVersion.versionCode);
          activeApiBaseRef.current = baseUsed;
          if (checkRes.success && checkRes.data?.latestRelease?.downloadUrl) {
            downloadUrl = checkRes.data.latestRelease.downloadUrl;
          }
        } catch {}

        if (!downloadUrl) {
          throw new Error('Download URL is missing for this release.');
        }

        if (downloadUrl.startsWith('/')) {
          const rootOrigin = activeApiBaseRef.current.replace(/\/api\/v1\/?$/, '');
          downloadUrl = `${rootOrigin}${downloadUrl}`;
        }

        const localUri = `${cacheDir}zookd-update-v${release.versionCode}.apk`;
        setStatus('downloading');
        setDownloadProgress(0);
        setDownloadedBytes(0);
        setTotalBytes(release.fileSize || 0);

        const resumable = FileSystem.createDownloadResumable(
          downloadUrl,
          localUri,
          {},
          (progressData) => {
            const expected =
              progressData.totalBytesExpectedToWrite > 0
                ? progressData.totalBytesExpectedToWrite
                : release.fileSize || 0;
            setDownloadedBytes(progressData.totalBytesWritten);
            if (expected > 0) {
              setTotalBytes(expected);
              const pct = Math.min(
                100,
                Math.max(0, Math.round((progressData.totalBytesWritten / expected) * 100))
              );
              setDownloadProgress(pct);
            }
          }
        );

        downloadResumableRef.current = resumable;
        const result = await resumable.downloadAsync();
        downloadResumableRef.current = null;

        if (!result || !result.uri) {
          throw new Error('APK download was interrupted or cancelled.');
        }

        setDownloadProgress(100);
        setStatus('verifying');

        if (release.sha256) {
          const actualHash = await apkUpdaterNative.computeFileSha256(result.uri);
          if (actualHash.toLowerCase() !== release.sha256.toLowerCase()) {
            await FileSystem.deleteAsync(result.uri, { idempotent: true }).catch(() => {});
            throw new Error(
              'SHA-256 verification failed! The downloaded APK did not match Neon checksum and was discarded.'
            );
          }
        }

        setDownloadedApkUri(result.uri);
        setStatus('installing');
        await apkUpdaterNative.installApk(result.uri);
        setStatus('ready');
      } catch (err: any) {
        downloadResumableRef.current = null;
        const msg = err?.message || 'Failed to download or install update';
        setErrorMessage(msg);
        setStatus('error');
        showAlert('Update Failed', msg);
      }
    },
    [checkForUpdates, installedVersion.versionCode, isAndroid, latestRelease, queryReleasesEndpoint]
  );

  // Run initial check exactly once on mount + throttled foreground checks
  useEffect(() => {
    if (!hasInitialCheckRef.current) {
      hasInitialCheckRef.current = true;
      void readInstalledVersion();
      void checkForUpdates();
    }

    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        const elapsed = Date.now() - lastCheckTimestampRef.current;
        if (elapsed > 180_000) {
          void checkForUpdates();
        }
      }
    });
    return () => sub.remove();
  }, [checkForUpdates, readInstalledVersion]);

  // Real-time update push when Admin publishes a new release
  useEffect(() => {
    if (!user) return;
    const handler = (payload: { release?: AppReleaseInfo }) => {
      const rel = payload?.release;
      if (!rel || String(rel.platform).toUpperCase() !== 'ANDROID') return;
      setLatestRelease(rel);
      setErrorMessage(null);
      setLastCheckedAt(new Date().toISOString());
      setReleaseHistory((prev) => {
        const filtered = prev.filter((item) => item.versionCode !== rel.versionCode);
        return [rel, ...filtered];
      });
      if (rel.versionCode > installedVersion.versionCode) {
        setUpdateAvailable(true);
        setIsMandatory(Boolean(rel.isMandatory));
        void notifyIfNewer(rel, installedVersion.versionCode);
      }
    };

    socketManager.on(SOCKET_EVENTS.APP_UPDATE_AVAILABLE, handler);
    return () => {
      socketManager.off(SOCKET_EVENTS.APP_UPDATE_AVAILABLE, handler);
    };
  }, [installedVersion.versionCode, notifyIfNewer, user]);

  const value = useMemo<AppUpdaterContextValue>(
    () => ({
      isAndroid,
      nativeSupported,
      installedVersion,
      latestRelease,
      releaseHistory,
      updateAvailable,
      isMandatory,
      status,
      downloadProgress,
      downloadedBytes,
      totalBytes,
      downloadedApkUri,
      lastCheckedAt,
      errorMessage,
      checkForUpdates,
      downloadAndInstall,
      installDownloadedApk,
      cancelDownload,
      openUnknownSourcesSettings,
    }),
    [
      isAndroid,
      nativeSupported,
      installedVersion,
      latestRelease,
      releaseHistory,
      updateAvailable,
      isMandatory,
      status,
      downloadProgress,
      downloadedBytes,
      totalBytes,
      downloadedApkUri,
      lastCheckedAt,
      errorMessage,
      checkForUpdates,
      downloadAndInstall,
      installDownloadedApk,
      cancelDownload,
      openUnknownSourcesSettings,
    ]
  );

  return <AppUpdaterContext.Provider value={value}>{children}</AppUpdaterContext.Provider>;
};

export function useAppUpdater(): AppUpdaterContextValue {
  const ctx = useContext(AppUpdaterContext);
  if (!ctx) {
    throw new Error('useAppUpdater must be used inside AppUpdateProvider');
  }
  return ctx;
}
