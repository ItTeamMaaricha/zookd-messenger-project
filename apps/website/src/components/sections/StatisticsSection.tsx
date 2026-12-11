import React from 'react';
import { PageContainer } from '@/components/layout/PageContainer';

export interface StatItem {
  value: string;
  label: string;
  detail: string;
}

export function StatisticsSection({ stats }: { stats: StatItem[] }) {
  return (
    <section className="border-y border-border bg-card/40 py-10">
      <PageContainer>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-6">
          {stats.map((st) => (
            <div key={st.label} className="space-y-1">
              <div className="text-2xl sm:text-3xl font-bold tracking-tight text-primary">{st.value}</div>
              <div className="text-sm font-semibold text-foreground">{st.label}</div>
              <div className="text-xs text-muted-foreground">{st.detail}</div>
            </div>
          ))}
        </div>
      </PageContainer>
    </section>
  );
}
