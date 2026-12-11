export const siteConfig = {
  name: 'Zookd Messenger',
  shortName: 'Zookd',
  description:
    'Enterprise-grade cross-platform messaging with X3DH + Double Ratchet E2EE, WebRTC & LiveKit SFU voice calling, strict 100-friend privacy, subscription-gated access, and Zero-PII permanent account deletion.',
  url: process.env.NEXT_PUBLIC_SITE_URL || 'https://zookd.app',
  webAppUrl: process.env.NEXT_PUBLIC_WEB_APP_URL || 'https://zookd-messenger-web.vercel.app',
  apiUrl: process.env.NEXT_PUBLIC_API_URL || 'https://zookd-messenger-project.onrender.com',
  apkDownloadUrl: process.env.NEXT_PUBLIC_APK_DOWNLOAD_URL || '/downloads/zookd-messenger-latest.apk',
  apkVersion: process.env.NEXT_PUBLIC_APK_VERSION || '1.0.0',
  apkSize: process.env.NEXT_PUBLIC_APK_SIZE || '42.8 MB',
  contactEmail: 'team@zookd.app',
  githubUrl: 'https://github.com/ItTeamMaaricha/zookd-messenger-project',
  ogImage: '/images/zookd-hero-light.jpg',
} as const;
