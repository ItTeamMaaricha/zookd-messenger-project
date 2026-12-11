import React from 'react';
import { generatePageMetadata } from '@/lib/seo/metadata';
import { buildBreadcrumbSchema, buildWebPageSchema } from '@/lib/seo/jsonld';
import { JsonLd } from '@/components/seo/JsonLd';
import { PageContainer, SectionWrapper } from '@/components/layout/PageContainer';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui';
import { ComparisonSection, CTASection, PageHeader } from '@/components/sections';

export const metadata = generatePageMetadata({
  title: 'Security & Cryptography Architecture',
  description:
    'Learn how Zookd Messenger protects conversations with X3DH + Double Ratchet, Sender Keys, AES-256-GCM media encryption, and Zero-PII Permanent Account Deletion.',
  path: '/security',
});

const SECURITY_PILLARS = [
  {
    title: 'X3DH + Double Ratchet (1-on-1)',
    detail:
      'Every private chat establishes forward-secret session keys using Ed25519 signing keys, X25519 identity keys, signed pre-keys, and single-use One-Time PreKeys.',
  },
  {
    title: 'Group Sender Keys & Rotation',
    detail:
      'Group messages encrypt once under a Sender Key symmetric ratchet, automatically rotating keys (GROUP_KEY_ROTATED) whenever members join or leave.',
  },
  {
    title: 'AES-256-GCM Encrypted Media',
    detail:
      'Images, videos, voice notes, and documents up to 50 MB are encrypted client-side with a fresh 32-byte key and verified via ciphertext SHA-256 before decryption.',
  },
  {
    title: 'Zero-PII Account Deletion',
    detail:
      'OTP-verified hard deletion erases PostgreSQL records, media objects, caches, and active sockets—leaving only an anonymous counter audit with zero personal identifiers.',
  },
];

export default function SecurityPage() {
  return (
    <>
      <JsonLd
        data={[
          buildWebPageSchema({
            title: 'Zookd Messenger Security Architecture',
            description: 'Zero-knowledge cryptography, device verification, and permanent deletion.',
            path: '/security',
          }),
          buildBreadcrumbSchema([
            { name: 'Home', path: '/' },
            { name: 'Security', path: '/security' },
          ]),
        ]}
      />

      <PageHeader
        breadcrumbs={[{ label: 'Home', href: '/' }, { label: 'Security' }]}
        badge="Zero-Knowledge Design"
        title="Cryptographic Privacy by Default"
        description="Built on @noble/curves, @noble/hashes, and @noble/ciphers with hardware-backed mobile key storage and verifiable 60-digit Safety Numbers."
      />

      <SectionWrapper>
        <PageContainer>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {SECURITY_PILLARS.map((p) => (
              <Card key={p.title} variant="default">
                <CardHeader>
                  <CardTitle>{p.title}</CardTitle>
                  <CardDescription>{p.detail}</CardDescription>
                </CardHeader>
              </Card>
            ))}
          </div>
        </PageContainer>
      </SectionWrapper>

      <ComparisonSection
        title="Privacy & Governance Guarantees"
        subtitle="Designed to protect both end-user confidentiality and workspace integrity."
        rows={[
          { capability: 'Server stores message plaintext', zookd: 'Never ([Encrypted Message])', standard: 'Often' },
          { capability: '60-Digit Safety Number Verification', zookd: true, standard: 'Varies' },
          { capability: 'Strict 100-Friend Cap & Stranger Block', zookd: true, standard: false },
          { capability: 'Irreversible Zero-PII Hard Deletion', zookd: true, standard: false },
        ]}
      />

      <CTASection
        title="Verify Zookd Security Yourself"
        description="Download the Android APK or reach out to our team for an architecture walkthrough."
        primaryAction={{ label: 'Download Android APK', href: '/download' }}
        secondaryAction={{ label: 'Contact Team', href: '/contact' }}
      />
    </>
  );
}
