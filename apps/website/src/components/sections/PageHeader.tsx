import React from 'react';
import { Badge, Breadcrumb, type BreadcrumbItem } from '@/components/ui';
import { PageContainer } from '@/components/layout/PageContainer';

export function PageHeader({
  breadcrumbs,
  badge,
  title,
  description,
  actions,
}: {
  breadcrumbs?: BreadcrumbItem[];
  badge?: string;
  title: string;
  description: string;
  actions?: React.ReactNode;
}) {
  return (
    <section className="border-b border-border bg-card/30 py-12 sm:py-16">
      <PageContainer className="space-y-4">
        {breadcrumbs && breadcrumbs.length > 0 && <Breadcrumb items={breadcrumbs} />}
        {badge && (
          <div>
            <Badge variant="primary">{badge}</Badge>
          </div>
        )}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
          <div className="space-y-3 max-w-3xl">
            <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-foreground">{title}</h1>
            <p className="text-base text-muted-foreground leading-relaxed">{description}</p>
          </div>
          {actions && <div className="shrink-0">{actions}</div>}
        </div>
      </PageContainer>
    </section>
  );
}
