import React from 'react';
import Image from 'next/image';
import { notFound } from 'next/navigation';
import { CheckCircle2 } from 'lucide-react';
import { FEATURES_DATA, getFeatureBySlug } from '@/data/features';
import { generatePageMetadata } from '@/lib/seo/metadata';
import { buildBreadcrumbSchema, buildWebPageSchema } from '@/lib/seo/jsonld';
import { JsonLd } from '@/components/seo/JsonLd';
import { PageContainer, SectionWrapper } from '@/components/layout/PageContainer';
import { Badge, Button, Card, CardDescription, CardHeader, CardTitle } from '@/components/ui';
import { CTASection, PageHeader } from '@/components/sections';

export function generateStaticParams() {
  return FEATURES_DATA.map((f) => ({ slug: f.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const feature = getFeatureBySlug(slug);
  if (!feature) {
    return generatePageMetadata({
      title: 'Feature Not Found',
      description: 'Requested feature module was not found.',
      path: `/features/${slug}`,
      noIndex: true,
    });
  }
  return generatePageMetadata({
    title: feature.shortTitle,
    description: feature.summary,
    path: `/features/${feature.slug}`,
  });
}

export default async function FeatureDetailPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const feature = getFeatureBySlug(slug);
  if (!feature) notFound();

  const related = FEATURES_DATA.filter((f) => f.slug !== feature.slug).slice(0, 3);

  return (
    <>
      <JsonLd
        data={[
          buildWebPageSchema({
            title: feature.title,
            description: feature.summary,
            path: `/features/${feature.slug}`,
          }),
          buildBreadcrumbSchema([
            { name: 'Home', path: '/' },
            { name: 'Features', path: '/features' },
            { name: feature.shortTitle, path: `/features/${feature.slug}` },
          ]),
        ]}
      />

      <PageHeader
        breadcrumbs={[
          { label: 'Home', href: '/' },
          { label: 'Features', href: '/features' },
          { label: feature.shortTitle },
        ]}
        badge={feature.category}
        title={feature.title}
        description={feature.heroDescription}
        actions={
          <Button variant="primary" size="md" href="/download">
            Download Android APK
          </Button>
        }
      />

      <SectionWrapper>
        <PageContainer className="space-y-12">
          {/* Featured Animated Product Image + Metrics */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
            <div className="lg:col-span-7">
              <div className="group overflow-hidden rounded-xl border border-border bg-card shadow-lg shadow-slate-900/5 animate-float-slow">
                <Image
                  src={feature.image.src}
                  alt={feature.image.alt}
                  width={1200}
                  height={675}
                  className="w-full h-auto object-cover transition-transform duration-500 group-hover:scale-[1.02]"
                />
              </div>
            </div>
            <div className="lg:col-span-5 grid grid-cols-1 gap-4">
              {feature.metrics.map((m) => (
                <Card key={m.label} variant="flat" padding="compact">
                  <div className="text-xs text-muted-foreground uppercase tracking-wider">{m.label}</div>
                  <div className="mt-1 text-2xl font-bold text-primary">{m.value}</div>
                </Card>
              ))}
            </div>
          </div>

          {/* Highlights & Notes */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
            <Card variant="default" className="space-y-4">
              <CardHeader>
                <CardTitle>What You Get</CardTitle>
                <CardDescription>Built into Android, iOS, and Web for everyday reliability.</CardDescription>
              </CardHeader>
              <ul className="space-y-3">
                {feature.highlights.map((h) => (
                  <li key={h} className="flex items-start gap-2.5 text-sm text-foreground">
                    <CheckCircle2 className="h-4 w-4 text-primary shrink-0 mt-0.5" aria-hidden="true" />
                    <span>{h}</span>
                  </li>
                ))}
              </ul>
            </Card>

            <div className="space-y-4">
              {feature.architectureNotes.map((note) => (
                <Card key={note.title} variant="elevated">
                  <CardHeader>
                    <Badge variant="soft" className="w-fit mb-1">
                      How It Protects You
                    </Badge>
                    <CardTitle>{note.title}</CardTitle>
                    <CardDescription>{note.detail}</CardDescription>
                  </CardHeader>
                </Card>
              ))}
            </div>
          </div>

          {/* Step-by-Step How It Works */}
          <div className="space-y-4">
            <h2 className="text-xl font-bold text-foreground">How It Works in the App</h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {feature.howItWorks.map((step) => (
                <Card key={step.step} variant="default" className="space-y-2">
                  <span className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-primary/15 border border-primary/30 font-mono text-xs font-bold text-primary">
                    {step.step}
                  </span>
                  <h3 className="text-sm font-semibold text-foreground">{step.title}</h3>
                  <p className="text-xs text-muted-foreground leading-relaxed">{step.detail}</p>
                </Card>
              ))}
            </div>
          </div>

          {/* Related Modules */}
          <div className="space-y-4 pt-2">
            <h2 className="text-xl font-bold text-foreground">Explore More Features</h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {related.map((r) => (
                <Card key={r.slug} variant="interactive" className="flex flex-col justify-between">
                  <CardHeader>
                    <Badge variant="outline" className="w-fit mb-1">
                      {r.category}
                    </Badge>
                    <CardTitle className="text-base">{r.shortTitle}</CardTitle>
                    <CardDescription className="text-xs">{r.summary}</CardDescription>
                  </CardHeader>
                  <div className="pt-4">
                    <Button variant="link" size="sm" href={`/features/${r.slug}`}>
                      Explore feature →
                    </Button>
                  </div>
                </Card>
              ))}
            </div>
          </div>
        </PageContainer>
      </SectionWrapper>

      <CTASection
        title="Ready to Try Zookd Messenger?"
        description="Download the latest Android APK or launch the Web app and request your subscription."
        primaryAction={{ label: 'Get Android APK', href: '/download' }}
        secondaryAction={{ label: 'Contact Team', href: '/contact' }}
      />
    </>
  );
}
