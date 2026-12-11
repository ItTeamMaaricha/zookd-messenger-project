import React from 'react';
import { Accordion, type AccordionItem } from '@/components/ui';
import { PageContainer, SectionWrapper } from '@/components/layout/PageContainer';

export function FAQSection({
  title = 'Frequently Asked Questions',
  subtitle,
  items,
}: {
  title?: string;
  subtitle?: string;
  items: AccordionItem[];
}) {
  return (
    <SectionWrapper>
      <PageContainer className="max-w-3xl space-y-8">
        <div className="space-y-2 text-center">
          <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground">{title}</h2>
          {subtitle && <p className="text-sm sm:text-base text-muted-foreground">{subtitle}</p>}
        </div>
        <Accordion items={items} defaultOpenId={items[0]?.id} />
      </PageContainer>
    </SectionWrapper>
  );
}
