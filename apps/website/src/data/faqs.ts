export interface FaqEntry {
  id: string;
  question: string;
  answer: string;
}

export const HOME_FAQS: FaqEntry[] = [
  {
    id: 'e2ee',
    question: 'Are my messages and voice calls private on Zookd Messenger?',
    answer:
      'Yes. All 1-on-1 and group chats are encrypted on your device before being sent, and voice calls use encrypted WebRTC and LiveKit audio streams. You can also verify any contact with a 60-digit Safety Number.',
  },
  {
    id: 'subscription',
    question: 'How do I activate my Zookd Messenger subscription?',
    answer:
      'After creating your account with your phone number and password, simply tap Request Subscription inside the app. Our onboarding team will contact you on your registered number to complete activation—unlocking your messenger immediately.',
  },
  {
    id: 'apk',
    question: 'How do I download and install the latest Android APK?',
    answer:
      'Go to the Download APK page, tap Download Latest APK, open the downloaded file on your Android phone, and allow installation if prompted. Then sign in or create your account.',
  },
  {
    id: 'privacy-limits',
    question: 'Why does Zookd have a 100-friend limit and friend-only chats?',
    answer:
      'Zookd is built for real, trusted connections—not spam. Because users must accept your friend request before messaging or calling you, strangers can never flood your inbox.',
  },
  {
    id: 'deletion',
    question: 'Can I permanently delete my account and data anytime?',
    answer:
      'Yes. In Settings, tap Permanently Delete My Account, verify via OTP, and confirm. All your personal data, messages, encryption keys, and shared files are permanently erased.',
  },
];
