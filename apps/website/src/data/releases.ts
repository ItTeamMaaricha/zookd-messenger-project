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
  changelog: string[];
}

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
    // Fallback to configured release metadata
  }

  return {
    version: siteConfig.apkVersion,
    buildNumber: 100,
    releaseDate: '2026-12-10',
    minAndroid: 'Android 8.0 (API 26)+',
    fileName: `zookd-messenger-v${siteConfig.apkVersion}.apk`,
    downloadUrl: siteConfig.apkDownloadUrl,
    fileSizeLabel,
    sha256,
    hasLocalBinary,
    changelog: [
      'Interactive 2-finger pinch-to-zoom (1x–5x), touch pan, and double-tap zoom in Image Viewer',
      'Upgraded Video & Document Viewers with drag-to-scrub timeline, fullscreen, and in-document search',
      'Subscription Access Gate with one-tap Request Subscription & instant real-time activation unlock',
      'Cross-platform WebRTC P2P & LiveKit SFU voice calling with Expo Go WebRTC crash protection',
      'End-to-End Encryption (X3DH + Double Ratchet + Group Sender Keys) via hardware-backed expo-secure-store',
    ],
  };
}
