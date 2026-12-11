import React from 'react';
import { Card } from '@/components/ui';
import { PageContainer, SectionWrapper } from '@/components/layout/PageContainer';

export interface ProcessStep {
  step: string;
  title: string;
  description: string;
}

export function ProcessSection({
  title,
  subtitle,
  steps,
}: {
  title: string;
  subtitle: string;
  steps: ProcessStep[];
}) {
  return (
    <SectionWrapper className="bg-card/25 border-y border-border">
      <PageContainer className="space-y-10">
        <div className="max-w-2xl space-y-2.5">
          <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground">{title}</h2>
          <p className="text-sm sm:text-base text-muted-foreground">{subtitle}</p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
          {steps.map((s) => (
            <Card key={s.step} variant="default" className="space-y-3">
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-md bg-primary/15 border border-primary/30 font-mono text-xs font-bold text-primary">
                {s.step}
              </span>
              <h3 className="text-base font-semibold text-foreground">{s.title}</h3>
              <p className="text-xs text-muted-foreground leading-relaxed">{s.description}</p>
            </Card>
          ))}
        </div>
      </PageContainer>
    </SectionWrapper>
  );
}
