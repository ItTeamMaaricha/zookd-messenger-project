import React from 'react';
import { Building2, Shield, Users } from 'lucide-react';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui';
import { PageContainer, SectionWrapper } from '@/components/layout/PageContainer';

const USE_CASES = [
  {
    icon: Building2,
    title: 'Client & Consulting Agencies',
    description:
      'Give verified clients a dedicated encrypted channel and voice calling line—gated by active subscription status.',
  },
  {
    icon: Users,
    title: 'Paid Communities & Cohorts',
    description:
      'Onboard members with 1-Month, 1-Year, or Custom expiration dates and automatic lockouts when plans expire.',
  },
  {
    icon: Shield,
    title: 'High-Trust Internal Teams',
    description:
      'Enforce 100-friend anti-spam boundaries, hardware-backed mobile E2EE keys, and Zero-PII offboarding.',
  },
];

export function UseCasesSection() {
  return (
    <SectionWrapper>
      <PageContainer className="space-y-8">
        <div className="max-w-2xl space-y-2">
          <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground">
            Built for Organizations That Value Control &amp; Privacy
          </h2>
          <p className="text-sm sm:text-base text-muted-foreground">
            Whether you are serving paying subscribers or managing a private workforce, Zookd keeps communication
            structured and verifiable.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {USE_CASES.map((u) => {
            const Icon = u.icon;
            return (
              <Card key={u.title} variant="default">
                <CardHeader>
                  <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 border border-primary/25 text-primary mb-2">
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <CardTitle className="text-base">{u.title}</CardTitle>
                  <CardDescription>{u.description}</CardDescription>
                </CardHeader>
              </Card>
            );
          })}
        </div>
      </PageContainer>
    </SectionWrapper>
  );
}
