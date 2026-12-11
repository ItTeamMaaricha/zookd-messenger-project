import React from 'react';
import { FEATURES_DATA } from '@/data/features';
import { generatePageMetadata } from '@/lib/seo/metadata';
import { buildBreadcrumbSchema, buildWebPageSchema } from '@/lib/seo/jsonld';
import { JsonLd } from '@/components/seo/JsonLd';
import {
  AnimatedFeatureHighlights,
  CTASection,
  FeaturesSection,
  ImageTextSection,
  InteractivePreviewSection,
  PageHeader,
} from '@/components/sections';

export const metadata = generatePageMetadata({
  title: 'Features & Messaging Experience',
  description:
    'Explore Zookd Messenger features for users: end-to-end encrypted chats, HD voice & group calls, pinch-to-zoom media & docs, custom themes, 100-friend anti-spam, and permanent deletion.',
  path: '/features',
});

export default function FeaturesIndexPage() {
  return (
    <>
      <JsonLd
        data={[
          buildWebPageSchema({
            title: 'Zookd Messenger Features',
            description: 'Complete overview of Zookd Messenger user features across Android, iOS, and Web.',
            path: '/features',
          }),
          buildBreadcrumbSchema([
            { name: 'Home', path: '/' },
            { name: 'Features', path: '/features' },
          ]),
        ]}
      />

      <PageHeader
        breadcrumbs={[{ label: 'Home', href: '/' }, { label: 'Features' }]}
        badge="Built for Users & Teams"
        title="Private Messaging, HD Voice & Rich Media—All in One Place"
        description="Every feature in Zookd Messenger is crafted to feel fast, familiar, and distraction-free across Android, iOS, and Web."
      />

      <AnimatedFeatureHighlights />

      <InteractivePreviewSection />

      <FeaturesSection
        title="Explore All 6 Core Capabilities"
        subtitle="Click any module below for a full visual breakdown and step-by-step walkthrough."
        features={FEATURES_DATA}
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
        imagePosition="right"
        action={{ label: 'Explore Themes & Sync', href: '/features/cross-platform-sync' }}
        tintedBackground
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
        imagePosition="left"
        action={{ label: 'Explore Permanent Deletion', href: '/features/account-deletion' }}
      />

      <CTASection
        title="Experience Zookd Messenger on Android or Web"
        description="Download the latest Android APK release or launch the web application in your browser."
        primaryAction={{ label: 'Download Android APK', href: '/download' }}
        secondaryAction={{ label: 'Contact Onboarding', href: '/contact' }}
      />
    </>
  );
}
