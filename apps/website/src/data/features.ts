export interface FeatureDetail {
  slug: string;
  title: string;
  shortTitle: string;
  category: string;
  iconName: 'lock' | 'phone' | 'file' | 'shield' | 'users' | 'trash';
  summary: string;
  heroDescription: string;
  highlights: string[];
  architectureNotes: { title: string; detail: string }[];
  metrics: { label: string; value: string }[];
  image: { src: string; alt: string };
  howItWorks: { step: string; title: string; detail: string }[];
}

export const FEATURES_DATA: FeatureDetail[] = [
  {
    slug: 'e2ee-messaging',
    title: 'End-to-End Encrypted 1-on-1 & Group Chats',
    shortTitle: 'End-to-End Encryption',
    category: 'Privacy',
    iconName: 'lock',
    summary:
      'Every message is encrypted on your device before it is sent—so only you and the people you talk to can ever read it.',
    heroDescription:
      'Whether you are messaging one friend or a private group of up to 200 members, Zookd locks every conversation with forward-secret encryption and verifiable 60-digit Safety Numbers.',
    highlights: [
      'Automatic end-to-end encryption for all 1-on-1 and group conversations',
      '60-digit Safety Number verification to confirm your contact’s identity',
      'Live typing indicators, 3-state Sent / Delivered / Read ticks, reactions & replies',
      'Edit text messages within 15 minutes or delete for everyone within 24 hours',
    ],
    architectureNotes: [
      {
        title: 'Only You Hold the Keys',
        detail:
          'Your encryption keys live on your phone and browser—never in plaintext on our servers.',
      },
      {
        title: 'Automatic Group Key Rotation',
        detail:
          'Whenever someone joins or leaves a group, group keys rotate automatically so past and future messages stay protected.',
      },
    ],
    metrics: [
      { label: 'Key Agreement', value: 'X3DH' },
      { label: '1-on-1 Security', value: 'Double Ratchet' },
      { label: 'Verification', value: '60 Digits' },
    ],
    image: {
      src: '/images/zookd-hero-light.jpg',
      alt: 'Zookd Messenger encrypted desktop web and Android mobile chats',
    },
    howItWorks: [
      { step: '01', title: 'Keys Generated Locally', detail: 'Your device creates X25519/Ed25519 identity keys on first sign-in.' },
      { step: '02', title: 'Encrypted Before Send', detail: 'Messages encrypt with Double Ratchet or Group Sender Keys in memory.' },
      { step: '03', title: 'Verify 60 Digits', detail: 'Compare Safety Numbers anytime in chat details to confirm zero tampering.' },
    ],
  },
  {
    slug: 'voice-calling',
    title: 'Crystal-Clear 1-on-1 & Group Audio Calling',
    shortTitle: 'Voice & Group Calls',
    category: 'Calling',
    iconName: 'phone',
    summary:
      'Start encrypted voice calls directly from any chat on Android or Web, and add more friends mid-call for group audio rooms.',
    heroDescription:
      'Enjoy lag-free Opus HD voice calls with built-in noise suppression and echo cancellation. Need to bring a colleague into a 1-on-1 call? Tap Add Participant to escalate live into a group audio room.',
    highlights: [
      'One-tap audio call button inside every private chat and friend profile',
      'Seamless calling between Web Browser and Android / iOS devices',
      'Echo cancellation, noise suppression, mute sync, and speakerphone controls',
      'Live 1-on-1 to Group Audio Call escalation without hanging up',
    ],
    architectureNotes: [
      {
        title: 'Reliable Cross-Platform Ringing',
        detail:
          'Instant incoming call notifications across Android and Web with automatic missed-call handling.',
      },
      {
        title: 'Audio-First Clarity',
        detail:
          'Focused on crisp voice quality and low battery usage—without cluttered video-call bloat.',
      },
    ],
    metrics: [
      { label: 'Audio Quality', value: 'Opus HD' },
      { label: 'Group Escalation', value: 'Live Mid-Call' },
      { label: 'Encryption', value: 'End-to-End' },
    ],
    image: {
      src: '/images/zookd-calling-light.jpg',
      alt: 'Zookd Messenger 1-on-1 WebRTC and LiveKit SFU group audio calls',
    },
    howItWorks: [
      { step: '01', title: 'Tap Voice Call', detail: 'Start a 1-on-1 call directly from any private chat header on Web or Mobile.' },
      { step: '02', title: 'Instant Cross-Platform Ring', detail: 'Recipients receive an immediate incoming call banner across Android and Web.' },
      { step: '03', title: 'Add Participants Live', detail: 'Escalate a 1-on-1 call into a multi-party group audio room without dropping.' },
    ],
  },
  {
    slug: 'media-sharing',
    title: 'Encrypted Photos, Videos, Voice Notes & Document Viewer',
    shortTitle: 'Media & Document Viewer',
    category: 'Media & Files',
    iconName: 'file',
    summary:
      'Share up to 50 MB photos, videos, documents, and interactive voice waveforms—with pinch-to-zoom, video scrubbing, and in-doc search.',
    heroDescription:
      'Send high-resolution photos, HD videos, PDFs, spreadsheets, and voice notes encrypted from your device. Open any attachment in a distraction-free modal viewer built for touch and desktop.',
    highlights: [
      'Send files up to 50 MB via Drag-and-Drop on Web or the Media Sheet on Android',
      'Pinch-to-zoom (1x–5x), finger drag-to-pan, double-tap zoom & 90° rotation for images',
      'Interactive scrubbable voice waveforms & custom video player with 1x / 1.5x / 2x speed',
      'Built-in CSV table viewer, PDF reader, and line-numbered code/text viewer with search',
    ],
    architectureNotes: [
      {
        title: 'Encrypted Before Upload',
        detail:
          'Media files are encrypted on your device with AES-256-GCM and verified with SHA-256 before playback.',
      },
      {
        title: 'Unified Gallery Strip',
        detail:
          'Swipe or click through shared chat photos, videos, and documents from a clean bottom thumbnail strip.',
      },
    ],
    metrics: [
      { label: 'Max File Size', value: '50 MB' },
      { label: 'Image Zoom', value: '1x – 5x Pinch' },
      { label: 'Playback Speed', value: '1x / 1.5x / 2x' },
    ],
    image: {
      src: '/images/zookd-media-light.jpg',
      alt: 'Zookd Messenger photo zoom, voice waveform, and PDF/CSV viewer',
    },
    howItWorks: [
      { step: '01', title: 'Pick or Drag-and-Drop', detail: 'Attach photos, videos, audio, PDFs, or spreadsheets up to 50 MB.' },
      { step: '02', title: 'Encrypted Upload', detail: 'Files encrypt on your device with AES-256-GCM and a SHA-256 check.' },
      { step: '03', title: 'Rich Modal Viewer', detail: 'Pinch-to-zoom photos, scrub video/audio waveforms, and search inside docs.' },
    ],
  },
  {
    slug: 'friend-first-privacy',
    title: 'Spam-Free 100-Friend Circle & Friend-Only Groups',
    shortTitle: 'Friend-First Privacy',
    category: 'Anti-Spam',
    iconName: 'users',
    summary:
      'Strangers can never message or call you. Every account is limited to 100 accepted friends, keeping your conversations peaceful and trusted.',
    heroDescription:
      'Unlike open messengers flooded with cold spam and unknown callers, Zookd requires mutual friend approval before anyone can start a private chat, add you to a group, or ring your phone.',
    highlights: [
      'Mutual friendship required before any 1-on-1 message or voice call',
      'Intentional 100-friend maximum keeps your network personal and spam-free',
      'Friend-only group invitations (up to 200 members per group)',
      'Granular Last Seen, Online Status, Read Receipts, and Phone Number privacy controls',
    ],
    architectureNotes: [
      {
        title: 'Zero Cold Messages',
        detail:
          'Non-friends cannot initiate private chats or send unsolicited attachments—enforced at both API and real-time layers.',
      },
      {
        title: 'Private Chat Archiving',
        detail:
          'Archive conversations to tidy up your inbox without affecting anyone else in the chat.',
      },
    ],
    metrics: [
      { label: 'Friend Circle', value: '100 Max' },
      { label: 'Group Capacity', value: '200 Members' },
      { label: 'Cold Spam', value: 'Blocked' },
    ],
    image: {
      src: '/images/zookd-privacy-light.jpg',
      alt: 'Zookd Messenger 60-digit Safety Number and friend-first privacy toggles',
    },
    howItWorks: [
      { step: '01', title: 'Send Friend Request', detail: 'Search by phone number or @username to invite someone you trust.' },
      { step: '02', title: 'Mutual Acceptance', detail: 'Chats and calls only unlock after both people accept the connection.' },
      { step: '03', title: 'Peaceful Inbox', detail: 'Keep up to 100 accepted friends and friend-only groups up to 200 members.' },
    ],
  },
  {
    slug: 'cross-platform-sync',
    title: 'Seamless Android, iOS & Web Experience with Custom Themes',
    shortTitle: 'Cross-Platform & Themes',
    category: 'Experience',
    iconName: 'shield',
    summary:
      'Switch effortlessly between Android, iOS, and Desktop Web—with System, Dark, or Light themes and 6 accent colors synced to your profile.',
    heroDescription:
      'Zookd Messenger delivers a fast, familiar 3-column desktop web layout and native mobile experience. Customize your look with Dark, Light, or System Auto mode plus 6 signature accent palettes.',
    highlights: [
      'Synchronized conversations across Android APK, iOS, and Web Browser',
      'Theme Mode (Dark, Light, System Auto) + 6 Accent Colors synced to your account',
      'Emoji reactions, starred messages, pinned messages, forwarding & in-chat search',
      'Fast phone + password sign-in with OTP verification for sign-up & password reset',
    ],
    architectureNotes: [
      {
        title: 'Linked Multi-Device Keys',
        detail:
          'View all your linked web and mobile devices anytime and revoke old devices in one tap.',
      },
      {
        title: 'Real-Time Sync',
        detail:
          'Appearance preferences, unread counts, and message edits sync across your active sessions.',
      },
    ],
    metrics: [
      { label: 'Platforms', value: 'Android / iOS / Web' },
      { label: 'Accent Colors', value: '6 Palettes' },
      { label: 'Theme Modes', value: 'Dark / Light / Auto' },
    ],
    image: {
      src: '/images/zookd-themes-light.jpg',
      alt: 'Zookd Messenger Dark and Light themes with 6 accent colors across Web and Android',
    },
    howItWorks: [
      { step: '01', title: 'Pick Your Theme', detail: 'Choose Dark, Light, or System Auto plus 6 curated accent colors in Settings.' },
      { step: '02', title: 'Synced Everywhere', detail: 'Your appearance preferences and chats stay consistent across Web and Mobile.' },
      { step: '03', title: 'Manage Linked Devices', detail: 'Inspect your active devices anytime and revoke old sessions in one tap.' },
    ],
  },
  {
    slug: 'account-deletion',
    title: 'Complete Privacy Control & Permanent Account Deletion',
    shortTitle: 'Permanent Deletion',
    category: 'Data Ownership',
    iconName: 'trash',
    summary:
      'Leave anytime with confidence. Permanent Account Deletion erases your profile, messages, keys, and media irreversibly.',
    heroDescription:
      'Your data belongs to you. When you trigger Permanently Delete My Account in Settings, Zookd verifies your phone via OTP and permanently wipes every personal record across databases and storage.',
    highlights: [
      'Available directly inside Settings on both Web and Mobile',
      'Protected by OTP re-authentication + explicit confirmation phrase',
      'Permanently deletes profile, friendships, E2EE keys, media files, and private chats',
      'Immediately signs out all active sessions across every device',
    ],
    architectureNotes: [
      {
        title: 'Zero Recoverable Data',
        detail:
          'Unlike apps that keep soft-deleted accounts for months, Zookd hard-deletes your personal data immediately.',
      },
      {
        title: 'Smooth Group Handover',
        detail:
          'If you were the sole admin of a group, ownership transfers automatically to the longest-standing member.',
      },
    ],
    metrics: [
      { label: 'Personal Data Left', value: '0 Bytes' },
      { label: 'Session Sign-Out', value: 'Instant' },
      { label: 'Recovery', value: 'None' },
    ],
    image: {
      src: '/images/zookd-deletion-light.jpg',
      alt: 'Zookd Messenger OTP-verified permanent account deletion shield',
    },
    howItWorks: [
      { step: '01', title: 'Request Deletion OTP', detail: 'Open Settings and request a one-time verification code to your phone.' },
      { step: '02', title: 'Confirm Phrase', detail: 'Enter the OTP and exact confirmation phrase to prevent accidental taps.' },
      { step: '03', title: 'Instant Hard Purge', detail: 'All profile, messages, keys, and media files are permanently wiped.' },
    ],
  },
];

export function getFeatureBySlug(slug: string): FeatureDetail | undefined {
  return FEATURES_DATA.find((f) => f.slug === slug);
}
