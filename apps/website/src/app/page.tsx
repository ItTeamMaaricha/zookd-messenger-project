import React from 'react';
import { siteConfig } from '@/config/site';
import { FEATURES_DATA } from '@/data/features';
import { HOME_FAQS } from '@/data/faqs';
import { generatePageMetadata } from '@/lib/seo/metadata';
import { buildFAQSchema, buildWebPageSchema } from '@/lib/seo/jsonld';
import { JsonLd } from '@/components/seo/JsonLd';
import {
  AnimatedFeatureHighlights,
  ComparisonSection,
  CTASection,
  FAQSection,
  FeaturesSection,
  HeroSection,
  ImageTextSection,
  InteractivePreviewSection,
  PlatformShowcaseStrip,
  ProcessSection,
  StatisticsSection,
  UseCasesSection,
} from '@/components/sections';

export const metadata = generatePageMetadata({
  title: 'End-to-End Encrypted Messaging, Voice Calling & Media Sharing',
  description: siteConfig.description,
  path: '/',
});

export default function HomePage() {
  return (
    <>
      <JsonLd
        data={[
          buildWebPageSchema({
            title: `${siteConfig.name} — Private. Encrypted. Controlled.`,
            description: siteConfig.description,
            path: '/',
          }),
          buildFAQSchema(HOME_FAQS),
        ]}
      />

      <HeroSection
        badgeText={`Android APK v${siteConfig.apkVersion} Available`}
        title="Private Messaging & Voice Calling Built for Trusted Connections"
        description="Zookd Messenger gives you end-to-end encrypted 1-on-1 and group chats, crystal-clear WebRTC & group audio calls, 50 MB encrypted media sharing, and a spam-free 100-friend circle across Android, iOS, and Web."
        actions={[
          { label: `Download Android APK (v${siteConfig.apkVersion})`, href: '/download', variant: 'primary' },
          { label: 'Launch Web App', href: siteConfig.webAppUrl, variant: 'outline', external: true },
        ]}
        highlights={[
          'Zero-Knowledge Encryption',
          '100-Friend Anti-Spam Cap',
          '50 MB Encrypted Media',
          'Instant Permanent Deletion',
        ]}
        image={{
          src: '/images/zookd-hero-light.jpg',
          alt: 'Zookd Messenger light-mode desktop web and Android mobile encrypted chat showcase',
          width: 1200,
          height: 675,
        }}
      />

      <StatisticsSection
        stats={[
          { value: 'X3DH + AES-256', label: 'End-to-End Encryption', detail: 'Messages encrypted on your device' },
          { value: '100 Max', label: 'Trusted Friend Circle', detail: 'Zero cold spam or unknown callers' },
          { value: '50 MB', label: 'Encrypted Media & Docs', detail: 'Pinch-to-zoom, waveforms & PDFs' },
          { value: '0 Bytes', label: 'Data Left On Delete', detail: 'Irreversible account purge anytime' },
        ]}
      />

      <InteractivePreviewSection />

      <AnimatedFeatureHighlights />

      <FeaturesSection
        title="Everything You Need for Private Daily Communication"
        subtitle="Designed around a fast, familiar chat experience on Android, iOS, and Web—without ads, tracking, or stranger spam."
        features={FEATURES_DATA}
      />

      <ImageTextSection
        badge="Crystal-Clear Voice Calling"
        title="1-on-1 & Group Audio Calls That Never Drop"
        description="Call friends directly from any private chat across Web and Android. Need another teammate in the conversation? Tap Add Participant mid-call to turn your 1-on-1 call into an encrypted group audio room."
        bullets={[
          'Seamless calling between Web Browser and Android / iOS devices',
          'Opus HD voice with echo cancellation, noise suppression & mute sync',
          'Live 1-on-1 to Group Audio Call escalation without hanging up',
        ]}
        image={{
          src: '/images/zookd-calling-light.jpg',
          alt: 'Zookd Messenger encrypted 1-on-1 and group audio call UI',
          width: 1200,
          height: 675,
        }}
        imagePosition="right"
        action={{ label: 'Explore Voice Calling', href: '/features/voice-calling' }}
        tintedBackground
      />

      <ImageTextSection
        badge="Rich Media & Document Viewer"
        title="Pinch-to-Zoom Photos, Interactive Voice Waveforms & Docs"
        description="Share photos, HD videos, voice notes, CSV spreadsheets, PDFs, and code files up to 50 MB. Open any attachment in a unified viewer with 1x–5x pinch-to-zoom, video scrubbing, and in-document search."
        bullets={[
          'Interactive 24/32-bar voice waveform scrubber with 1x / 1.5x / 2x speed',
          'Pinch-to-zoom (1x–5x), touch drag-to-pan, double-tap & 90° photo rotation',
          'Built-in PDF reader, CSV table grid & line-numbered text search',
        ]}
        image={{
          src: '/images/zookd-media-light.jpg',
          alt: 'Zookd Messenger photo zoom, voice waveform, and document viewer showcase',
          width: 1200,
          height: 675,
        }}
        imagePosition="left"
        action={{ label: 'Explore Media & Docs', href: '/features/media-sharing' }}
      />

      <ImageTextSection
        badge="Spam-Free & Verifiable"
        title="Friend-First Privacy & 60-Digit Safety Numbers"
        description="Strangers can never message or call you on Zookd. Verify your friends using 60-digit Safety Numbers, customize your Last Seen and Read Receipts, and permanently delete your account whenever you choose."
        bullets={[
          'Mutual friend approval required before anyone can chat or call you',
          '60-digit Safety Number verification across Web and Mobile devices',
          'OTP-verified Permanent Account Deletion erases all personal data irreversibly',
        ]}
        image={{
          src: '/images/zookd-privacy-light.jpg',
          alt: 'Zookd Messenger 60-digit Safety Number verification and privacy toggles',
          width: 1200,
          height: 675,
        }}
        imagePosition="right"
        action={{ label: 'Explore Privacy & Safety', href: '/features/friend-first-privacy' }}
        tintedBackground
      />

      <ImageTextSection
        badge="Personalize Your Look"
        title="Dark, Light & System Themes with 6 Accent Colors"
        description="Make Zookd feel like yours. Switch between Dark, Light, or System Auto themes and pick from Emerald, Ocean, Indigo, Violet, Rose, or Amber accents—synced automatically between Web and Android."
        bullets={[
          'Instant Dark, Light, or System Auto OS theme matching',
          '6 curated accent palettes synced across every device',
          'Clean 3-column Desktop Web and native Mobile layouts',
        ]}
        image={{
          src: '/images/zookd-themes-light.jpg',
          alt: 'Zookd Messenger Dark and Light themes with 6 accent colors',
          width: 1200,
          height: 675,
        }}
        imagePosition="left"
        action={{ label: 'Explore Themes & Sync', href: '/features/cross-platform-sync' }}
      />

      <ImageTextSection
        badge="Complete Data Ownership"
        title="Permanent Account Deletion When You Want Out"
        description="Unlike platforms that quietly archive your chats forever, Zookd gives you an OTP-verified Permanent Delete button in Settings that erases your profile, keys, media, and private chats immediately."
        bullets={[
          'OTP verification + confirmation phrase protects against accidents',
          'Hard-deletes messages, E2EE keys, and physical media files',
          'Automatically signs out every active session on all devices',
        ]}
        image={{
          src: '/images/zookd-deletion-light.jpg',
          alt: 'Zookd Messenger permanent account deletion and zero-PII reset shield',
          width: 1200,
          height: 675,
        }}
        imagePosition="right"
        action={{ label: 'Explore Permanent Deletion', href: '/features/account-deletion' }}
        tintedBackground
      />

      <PlatformShowcaseStrip />

      <UseCasesSection />

      <ProcessSection
        title="How to Get Started on Zookd Messenger"
        subtitle="Joining Zookd takes less than a minute—download the Android APK or open the Web app and request your subscription."
        steps={[
          {
            step: '01',
            title: 'Download or Open Web',
            description: 'Install the latest Android APK directly or open the Zookd Web client in any browser.',
          },
          {
            step: '02',
            title: 'Create Your Account',
            description: 'Register with your phone number, quick OTP verification, and personal password.',
          },
          {
            step: '03',
            title: 'Request Subscription',
            description: 'Tap Request Subscription—our onboarding team contacts you on your number to activate your plan.',
          },
          {
            step: '04',
            title: 'Start Encrypted Chats',
            description: 'Add trusted friends, start private or group chats, share 50 MB files, and make HD voice calls.',
          },
        ]}
      />

      <ComparisonSection
        title="Why Users Switch to Zookd Messenger"
        subtitle="Built for people and teams who want peaceful, verifiable, end-to-end encrypted communication."
        rows={[
          { capability: '1-on-1 & Group End-to-End Encryption', zookd: true, standard: 'Varies' },
          { capability: '60-Digit Safety Number Verification', zookd: true, standard: 'Limited' },
          { capability: 'Zero Cold Spam (100-Friend & Friend-First Gate)', zookd: true, standard: false },
          { capability: 'Interactive Voice Waveforms & 50 MB Encrypted Media', zookd: true, standard: 'Compressed / Limited' },
          { capability: '1-on-1 Calls with Live Group Audio Escalation', zookd: true, standard: 'Often requires new call' },
          { capability: 'Synced Dark/Light Themes & 6 Accent Colors', zookd: true, standard: false },
          { capability: 'Instant Zero-PII Permanent Account Deletion', zookd: true, standard: 'Soft-delete retention' },
        ]}
      />

      <FAQSection
        subtitle="Answers to common questions about Zookd encryption, subscription activation, and Android APK installation."
        items={HOME_FAQS.map((f) => ({ id: f.id, title: f.question, content: f.answer }))}
      />

      <CTASection
        title="Download Zookd Messenger for Android or Launch on Web"
        description="Get the latest Android APK release directly or open the web app—then tap Request Subscription to activate your account."
        primaryAction={{ label: 'Download Latest APK', href: '/download' }}
        secondaryAction={{ label: 'Contact Onboarding Team', href: '/contact' }}
      />
    </>
  );
}
