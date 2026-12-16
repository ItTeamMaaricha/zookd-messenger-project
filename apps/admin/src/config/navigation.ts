import React from 'react';
import {
  Activity,
  BellRing,
  CreditCard,
  DownloadCloud,
  FileCode2,
  FolderArchive,
  KeyRound,
  MessageSquare,
  PhoneCall,
  ScrollText,
  Settings,
  ShieldCheck,
  Smartphone,
  Users,
} from 'lucide-react';

export interface AdminNavItem {
  href: string;
  label: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
  permission: string;
  group: 'OPERATIONS' | 'COMMUNICATIONS' | 'GOVERNANCE';
}

export const ADMIN_NAV_GROUPS: {
  id: AdminNavItem['group'];
  label: string;
}[] = [
  { id: 'OPERATIONS', label: 'Core Operations' },
  { id: 'COMMUNICATIONS', label: 'Communications & Storage' },
  { id: 'GOVERNANCE', label: 'Telemetry & RBAC' },
];

export const ADMIN_NAV_ITEMS: AdminNavItem[] = [
  {
    href: '/',
    label: 'Overview',
    description: 'Platform KPIs & runtime health',
    icon: Activity,
    permission: 'overview:read',
    group: 'OPERATIONS',
  },
  {
    href: '/users',
    label: 'Messenger Users',
    description: 'Accounts, limits & moderation',
    icon: Users,
    permission: 'users:read',
    group: 'OPERATIONS',
  },
  {
    href: '/otps',
    label: 'OTP Monitor',
    description: 'Live verification code stream',
    icon: KeyRound,
    permission: 'otps:read',
    group: 'OPERATIONS',
  },
  {
    href: '/subscriptions',
    label: 'Subscriptions',
    description: 'Plans & payment verification',
    icon: CreditCard,
    permission: 'subscriptions:read',
    group: 'OPERATIONS',
  },
  {
    href: '/conversations',
    label: 'Chats & Groups',
    description: 'Metadata & group controls',
    icon: MessageSquare,
    permission: 'conversations:read',
    group: 'COMMUNICATIONS',
  },
  {
    href: '/calls',
    label: 'Voice Calls',
    description: 'WebRTC P2P & LiveKit SFU',
    icon: PhoneCall,
    permission: 'calls:read',
    group: 'COMMUNICATIONS',
  },
  {
    href: '/notifications',
    label: 'Notifications',
    description: 'Push token and delivery health',
    icon: BellRing,
    permission: 'system:read',
    group: 'COMMUNICATIONS',
  },
  {
    href: '/media',
    label: 'Media Storage',
    description: 'Encrypted blobs & attachments',
    icon: FolderArchive,
    permission: 'media:read',
    group: 'COMMUNICATIONS',
  },
  {
    href: '/devices',
    label: 'E2EE Devices',
    description: 'Identity keys & One-Time PreKeys',
    icon: Smartphone,
    permission: 'devices:read',
    group: 'COMMUNICATIONS',
  },
  {
    href: '/releases',
    label: 'App Releases',
    description: 'Android OTA APK & Neon updates',
    icon: DownloadCloud,
    permission: 'system:read',
    group: 'COMMUNICATIONS',
  },
  {
    href: '/logs',
    label: 'Live Debug Logs',
    description: 'HTTP, Socket & Error stream',
    icon: ScrollText,
    permission: 'logs:read',
    group: 'GOVERNANCE',
  },
  {
    href: '/audit',
    label: 'Audit & Deletion',
    description: 'Admin & Zero-PII ledgers',
    icon: FileCode2,
    permission: 'audit:read',
    group: 'GOVERNANCE',
  },
  {
    href: '/admins',
    label: 'Admin Team & Roles',
    description: 'RBAC operators & permissions',
    icon: ShieldCheck,
    permission: 'admins:read',
    group: 'GOVERNANCE',
  },
  {
    href: '/settings',
    label: 'System Config',
    description: 'Limits, integrations & seeding',
    icon: Settings,
    permission: 'system:read',
    group: 'GOVERNANCE',
  },
];
