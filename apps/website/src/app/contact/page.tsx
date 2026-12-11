import React from 'react';
import { Mail, PhoneCall, ShieldCheck } from 'lucide-react';
import { siteConfig } from '@/config/site';
import { generatePageMetadata } from '@/lib/seo/metadata';
import { buildBreadcrumbSchema, buildWebPageSchema } from '@/lib/seo/jsonld';
import { JsonLd } from '@/components/seo/JsonLd';
import { PageContainer, SectionWrapper } from '@/components/layout/PageContainer';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui';
import { ContactForm, PageHeader } from '@/components/sections';

export const metadata = generatePageMetadata({
  title: 'Contact & Client Inquiries',
  description:
    'Contact the Zookd Messenger team for subscription activation, private deployments, or product demonstrations.',
  path: '/contact',
});

export default function ContactPage() {
  return (
    <>
      <JsonLd
        data={[
          buildWebPageSchema({
            title: 'Contact Zookd Messenger',
            description: 'Client inquiries, subscriptions, and private deployment requests.',
            path: '/contact',
          }),
          buildBreadcrumbSchema([
            { name: 'Home', path: '/' },
            { name: 'Contact', path: '/contact' },
          ]),
        ]}
      />

      <PageHeader
        breadcrumbs={[{ label: 'Home', href: '/' }, { label: 'Contact' }]}
        badge="Client & Team Support"
        title="Talk With the Zookd Team"
        description="Request a product walkthrough, inquire about subscription activation, or discuss private hosting for your organization."
      />

      <SectionWrapper>
        <PageContainer className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-7">
            <ContactForm />
          </div>

          <div className="lg:col-span-5 space-y-4">
            <Card variant="default">
              <CardHeader>
                <div className="flex items-center gap-2 text-primary text-sm font-semibold">
                  <PhoneCall className="h-4 w-4" />
                  Subscription Verification
                </div>
                <CardTitle className="text-base">Direct Phone Onboarding</CardTitle>
                <CardDescription>
                  Already registered in the Zookd app? Tap <strong>Request Subscription</strong> inside the app and our
                  team will reach out directly to your registered number.
                </CardDescription>
              </CardHeader>
            </Card>

            <Card variant="default">
              <CardHeader>
                <div className="flex items-center gap-2 text-primary text-sm font-semibold">
                  <Mail className="h-4 w-4" />
                  Direct Email
                </div>
                <CardTitle className="text-base">{siteConfig.contactEmail}</CardTitle>
                <CardDescription>
                  For enterprise deployment inquiries, custom branding, or security architecture reviews.
                </CardDescription>
              </CardHeader>
            </Card>

            <Card variant="flat">
              <CardHeader>
                <div className="flex items-center gap-2 text-primary text-sm font-semibold">
                  <ShieldCheck className="h-4 w-4" />
                  Privacy First
                </div>
                <CardDescription>
                  Zookd teams never ask for your password, OTP, or E2EE recovery keys during onboarding.
                </CardDescription>
              </CardHeader>
            </Card>
          </div>
        </PageContainer>
      </SectionWrapper>
    </>
  );
}
