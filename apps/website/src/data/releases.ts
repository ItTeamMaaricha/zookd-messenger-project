import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { siteConfig } from '@/config/site';

export interface AndroidReleaseInfo {
  version: string;
  buildNumber: number;
  releaseDate: string;
  minAndroid: string;
  fileName: string;
  downloadUrl: string;
  fileSizeLabel: string;
  sha256: string | null;
  hasLocalBinary: boolean;
  hasRemoteBinary: boolean;
  releaseTitle?: string | null;
  features: string[];
  fixes: string[];
  changelog: string[];
}

const DEFAULT_CHANGELOG = [
  'F-Droid style automatic in-app Android self-updater via Neon Database & Neon Object Storage',
  'Native PackageInstaller & SHA-256 verification right inside Settings → App Updates',
  'Real-time APP_UPDATE notifications & live WebSocket update alerts',
  'WebRTC Mesh fallback for multi-person & "Add Person" voice conference calls alongside LiveKit SFU',
  'Native OS incoming call notifications with Answer / Hang up controls on Phone & PC',
];

export function getLatestAndroidRelease(): AndroidReleaseInfo {
  const localApkPath = path.resolve(process.cwd(), 'public/downloads/zookd-messenger-latest.apk');
  let hasLocalBinary = false;
  let fileSizeLabel: string = siteConfig.apkSize;
  let sha256: string | null = null;

  try {
    if (fs.existsSync(localApkPath)) {
      const stat = fs.statSync(localApkPath);
      if (stat.size > 0) {
        hasLocalBinary = true;
        fileSizeLabel = `${(stat.size / (1024 * 1024)).toFixed(1)} MB`;
        const buf = fs.readFileSync(localApkPath);
        sha256 = crypto.createHash('sha256').update(buf).digest('hex');
      }
    }
  } catch {
    // Fallback to configured / remote release metadata
  }

  return {
    version: siteConfig.apkVersion,
    buildNumber: 2,
    releaseDate: '2026-12-16',
    minAndroid: 'Android 8.0 (API 26)+',
    fileName: `zookd-messenger-v${siteConfig.apkVersion}.apk`,
    downloadUrl: '/api/download/apk',
    fileSizeLabel,
    sha256,
    hasLocalBinary,
    hasRemoteBinary: Boolean(siteConfig.apiUrl),
    releaseTitle: `Zookd Messenger v${siteConfig.apkVersion}`,
    features: DEFAULT_CHANGELOG,
    fixes: [],
    changelog: DEFAULT_CHANGELOG,
  };
}

export async function fetchLatestAndroidRelease(): Promise<AndroidReleaseInfo> {
  const base = getLatestAndroidRelease();
  if (base.hasLocalBinary) {
    return base;
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    const res = await fetch(`${siteConfig.apiUrl.replace(/\/+$/, '')}/api/v1/releases/apk`, {
      cache: 'no-store',
      signal: controller.signal,
    }).finally(() => clearTimeout(timer));

    if (res.ok) {
      const json = (await res.json()) as {
        success?: boolean;
        data?: {
          available?: boolean;
          version?: string;
          versionName?: string;
          versionCode?: number;
          releaseTitle?: string | null;
          features?: string[];
          fixes?: string[];
          fileName?: string;
          fileSizeLabel?: string;
          sha256?: string | null;
          publishedAt?: string | null;
          updatedAt?: string | null;
        };
      };
      if (json?.success && json.data?.available) {
        const remoteFeatures = Array.isArray(json.data.features) ? json.data.features : [];
        const remoteFixes = Array.isArray(json.data.fixes) ? json.data.fixes : [];
        const combinedChangelog = [...remoteFeatures, ...remoteFixes];
        const dateSource = json.data.publishedAt || json.data.updatedAt;

        return {
          ...base,
          version: json.data.versionName || json.data.version || base.version,
          buildNumber:
            typeof json.data.versionCode === 'number' && json.data.versionCode > 0
              ? json.data.versionCode
              : base.buildNumber,
          releaseTitle: json.data.releaseTitle || base.releaseTitle,
          features: remoteFeatures.length > 0 ? remoteFeatures : base.features,
          fixes: remoteFixes,
          changelog: combinedChangelog.length > 0 ? combinedChangelog : base.changelog,
          fileName: json.data.fileName || base.fileName,
          fileSizeLabel: json.data.fileSizeLabel || base.fileSizeLabel,
          sha256: json.data.sha256 || base.sha256,
          releaseDate: dateSource ? dateSource.slice(0, 10) : base.releaseDate,
          hasRemoteBinary: true,
        };
      }
    }
  } catch {
    // Graceful fallback when offline or backend is cold-starting
  }

  return base;
}
