import React from 'react';
import { CheckCircle2 } from 'lucide-react';
import { generatePageMetadata } from '@/lib/seo/metadata';
import { buildBreadcrumbSchema, buildWebPageSchema } from '@/lib/seo/jsonld';
import { JsonLd } from '@/components/seo/JsonLd';
import { PageContainer, SectionWrapper } from '@/components/layout/PageContainer';
import { Badge, Button, Card, CardDescription, CardHeader, CardTitle } from '@/components/ui';
import { PageHeader, ProcessSection } from '@/components/sections';

export const metadata = generatePageMetadata({
  title: 'Subscription & Access Plans',
  description:
    'Choose a Monthly, Annual, or Custom Zookd Messenger subscription plan. Request access in one tap inside the app and get verified directly by our onboarding team.',
  path: '/pricing',
});

const PLANS = [
  {
    name: 'Monthly Plan',
    badge: 'Flexible',
    duration: '1 Month',
    description: 'Full access to encrypted messaging, voice calling, and 50 MB media sharing on a flexible monthly schedule.',
    features: [
      'End-to-End Encrypted 1-on-1 & Group Chats',
      'HD 1-on-1 & Group Audio Calls',
      '50 MB Encrypted Photos, Videos & Docs',
      'Android APK, iOS & Web Browser Access',
    ],
  },
  {
    name: 'Annual Plan',
    badge: 'Most Popular',
    duration: '1 Year',
    featured: true,
    description: 'Uninterrupted year-round private communication across all your linked devices with priority onboarding.',
    features: [
      'Everything in Monthly Plan',
      'Priority Phone Onboarding & Support',
      'Multi-Device Sync & Safety Numbers',
      'Custom Dark/Light Themes & 6 Accent Colors',
    ],
  },
  {
    name: 'Team & Custom',
    badge: 'Tailored',
    duration: 'Custom Duration',
    description: 'Custom subscription schedules for organizations, client networks, and private communities.',
    features: [
      'Flexible Custom Validity Dates',
      'Dedicated Onboarding Assistance',
      'Friend-Only Groups up to 200 Members',
      'Seamless Renewal Without Losing Chat History',
    ],
  },
];

export default function PricingPage() {
  return (
    <>
      <JsonLd
        data={[
          buildWebPageSchema({
            title: 'Zookd Messenger Subscription Plans',
            description: 'Monthly, Annual, and Custom Zookd Messenger subscription plans.',
            path: '/pricing',
          }),
          buildBreadcrumbSchema([
            { name: 'Home', path: '/' },
            { name: 'Subscription', path: '/pricing' },
          ]),
        ]}
      />

      <PageHeader
        breadcrumbs={[{ label: 'Home', href: '/' }, { label: 'Subscription' }]}
        badge="Simple Onboarding"
        title="Private Access Built Around Personal Verification"
        description="Sign up in the app, tap Request Subscription, and our team will contact you directly on your registered phone number to activate your plan."
      />

      <SectionWrapper>
        <PageContainer>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {PLANS.map((plan) => (
              <Card
                key={plan.name}
                variant={plan.featured ? 'featured' : 'default'}
                className="flex flex-col justify-between space-y-6"
              >
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <Badge variant={plan.featured ? 'primary' : 'outline'}>{plan.badge}</Badge>
                    <span className="text-xs font-mono text-muted-foreground">{plan.duration}</span>
                  </div>
                  <CardHeader>
                    <CardTitle>{plan.name}</CardTitle>
                    <CardDescription>{plan.description}</CardDescription>
                  </CardHeader>
                  <ul className="space-y-2.5 text-xs text-foreground">
                    {plan.features.map((f) => (
                      <li key={f} className="flex items-start gap-2">
                        <CheckCircle2 className="h-4 w-4 text-primary shrink-0 mt-0.5" />
                        <span>{f}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <Button variant={plan.featured ? 'primary' : 'outline'} fullWidth href="/download">
                  Download App &amp; Request
                </Button>
              </Card>
            ))}
          </div>
        </PageContainer>
      </SectionWrapper>

      <ProcessSection
        title="How Subscription Activation Works"
        subtitle="Get up and running in four simple steps—your previous chats are always preserved."
        steps={[
          { step: '01', title: 'Create Your Account', description: 'Register with your phone number, OTP verification, and password.' },
          { step: '02', title: 'Tap Request Subscription', description: 'Press one button on the welcome screen to notify our team.' },
          { step: '03', title: 'Quick Phone Confirmation', description: 'Our team contacts you on your registered number to complete setup.' },
          { step: '04', title: 'Start Messaging Instantly', description: 'Your app unlocks automatically—even if you renew later, all past chats stay intact.' },
        ]}
      />
    </>
  );
}
