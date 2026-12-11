export interface NavLinkItem {
  label: string;
  href: string;
  description?: string;
}

export const mainNavigation: NavLinkItem[] = [
  { label: 'Features', href: '/features' },
  { label: 'Security', href: '/security' },
  { label: 'Subscription', href: '/pricing' },
  { label: 'Download APK', href: '/download' },
  { label: 'Contact', href: '/contact' },
];

export const footerNavigation = {
  product: [
    { label: 'Features Overview', href: '/features' },
    { label: 'E2EE Security', href: '/security' },
    { label: 'Android APK Download', href: '/download' },
    { label: 'Subscription Plans', href: '/pricing' },
  ],
  capabilities: [
    { label: 'Encrypted Chats', href: '/features/e2ee-messaging' },
    { label: 'Voice & Group Calls', href: '/features/voice-calling' },
    { label: 'Media & Doc Viewer', href: '/features/media-sharing' },
    { label: 'Friend-First Privacy', href: '/features/friend-first-privacy' },
  ],
  company: [
    { label: 'Contact Support', href: '/contact' },
    { label: 'Themes & Multi-Device', href: '/features/cross-platform-sync' },
    { label: 'Permanent Deletion', href: '/features/account-deletion' },
  ],
};
