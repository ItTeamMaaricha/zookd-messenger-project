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
  changelog: string[];
}

const DEFAULT_CHANGELOG = [
  'Animated shimmer skeleton & wave-dot loading indicators across Chats, Friends, Calls & Messages',
  'WebRTC Mesh fallback for multi-person & "Add Person" voice conference calls alongside LiveKit SFU',
  'Native OS incoming call notifications with Answer / Hang up controls on Phone & PC',
  'Zero-knowledge PBKDF2 + AES-256-GCM E2EE key backup vault & cross-login key recovery',
  'WhatsApp/Telegram-style in-app Media Viewer for images, video, audio waveforms & documents',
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
    buildNumber: 100,
    releaseDate: '2026-12-15',
    minAndroid: 'Android 8.0 (API 26)+',
    fileName: `zookd-messenger-v${siteConfig.apkVersion}.apk`,
    downloadUrl: '/api/download/apk',
    fileSizeLabel,
    sha256,
    hasLocalBinary,
    hasRemoteBinary: Boolean(siteConfig.apiUrl),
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
          fileName?: string;
          fileSizeLabel?: string;
          sha256?: string | null;
          updatedAt?: string | null;
        };
      };
      if (json?.success && json.data?.available) {
        return {
          ...base,
          version: json.data.version || base.version,
          fileName: json.data.fileName || base.fileName,
          fileSizeLabel: json.data.fileSizeLabel || base.fileSizeLabel,
          sha256: json.data.sha256 || base.sha256,
          releaseDate: json.data.updatedAt
            ? json.data.updatedAt.slice(0, 10)
            : base.releaseDate,
          hasRemoteBinary: true,
        };
      }
    }
  } catch {
    // Graceful fallback when offline or backend is cold-starting
  }

  return base;
}
