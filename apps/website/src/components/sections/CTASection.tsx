import React from 'react';
import { Button, Card } from '@/components/ui';
import { PageContainer, SectionWrapper } from '@/components/layout/PageContainer';

export function CTASection({
  title,
  description,
  primaryAction,
  secondaryAction,
}: {
  title: string;
  description: string;
  primaryAction: { label: string; href: string; external?: boolean };
  secondaryAction?: { label: string; href: string; external?: boolean };
}) {
  return (
    <SectionWrapper>
      <PageContainer>
        <Card variant="featured" padding="lg" className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-6">
          <div className="space-y-2 max-w-2xl">
            <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground">{title}</h2>
            <p className="text-sm sm:text-base text-muted-foreground">{description}</p>
          </div>
          <div className="flex flex-wrap gap-3 shrink-0">
            <Button variant="primary" size="lg" href={primaryAction.href} external={primaryAction.external}>
              {primaryAction.label}
            </Button>
            {secondaryAction && (
              <Button variant="outline" size="lg" href={secondaryAction.href} external={secondaryAction.external}>
                {secondaryAction.label}
              </Button>
            )}
          </div>
        </Card>
      </PageContainer>
    </SectionWrapper>
  );
}
