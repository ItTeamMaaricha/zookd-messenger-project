import React from 'react';
import Link from 'next/link';
import { ArrowRight, FileText, Lock, PhoneCall, ShieldCheck, Trash2, Users } from 'lucide-react';
import { FeatureDetail } from '@/data/features';
import { Badge, Card, CardDescription, CardHeader, CardTitle } from '@/components/ui';
import { PageContainer, SectionWrapper } from '@/components/layout/PageContainer';

const ICON_MAP = {
  lock: Lock,
  phone: PhoneCall,
  file: FileText,
  shield: ShieldCheck,
  users: Users,
  trash: Trash2,
};

export function FeaturesSection({
  title,
  subtitle,
  features,
}: {
  title: string;
  subtitle: string;
  features: FeatureDetail[];
}) {
  return (
    <SectionWrapper>
      <PageContainer className="space-y-10">
        <div className="max-w-2xl space-y-2.5">
          <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground">{title}</h2>
          <p className="text-sm sm:text-base text-muted-foreground">{subtitle}</p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {features.map((item) => {
            const Icon = ICON_MAP[item.iconName] || ShieldCheck;
            return (
              <Link key={item.slug} href={`/features/${item.slug}`} className="group block">
                <Card variant="interactive" className="h-full flex flex-col justify-between">
                  <CardHeader>
                    <div className="flex items-center justify-between gap-3 mb-2">
                      <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/15 border border-primary/30 text-primary">
                        <Icon className="h-5 w-5" aria-hidden="true" />
                      </div>
                      <Badge variant="outline">{item.category}</Badge>
                    </div>
                    <CardTitle className="group-hover:text-primary transition-colors">
                      {item.shortTitle}
                    </CardTitle>
                    <CardDescription>{item.summary}</CardDescription>
                  </CardHeader>
                  <div className="pt-5 flex items-center gap-1.5 text-xs font-semibold text-primary">
                    <span>Explore architecture</span>
                    <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-1" />
                  </div>
                </Card>
              </Link>
            );
          })}
        </div>
      </PageContainer>
    </SectionWrapper>
  );
}
