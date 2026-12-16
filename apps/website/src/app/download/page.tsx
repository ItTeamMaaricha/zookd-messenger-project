import React from 'react';
import { CheckCircle2, Download, Globe, ShieldCheck, Smartphone } from 'lucide-react';
import { siteConfig } from '@/config/site';
import { fetchLatestAndroidRelease } from '@/data/releases';
import { generatePageMetadata } from '@/lib/seo/metadata';
import { buildBreadcrumbSchema, buildSoftwareApplicationSchema, buildWebPageSchema } from '@/lib/seo/jsonld';
import { JsonLd } from '@/components/seo/JsonLd';
import { PageContainer, SectionWrapper } from '@/components/layout/PageContainer';
import { Alert, Badge, Button, Card, CardDescription, CardHeader, CardTitle } from '@/components/ui';
import { PageHeader } from '@/components/sections';

export const metadata = generatePageMetadata({
  title: 'Download Zookd Messenger Android APK',
  description:
    'Download the latest released Zookd Messenger Android APK with X3DH + Double Ratchet E2EE, WebRTC & LiveKit voice calling, and encrypted media sharing.',
  path: '/download',
});

export const dynamic = 'force-dynamic';

export default async function DownloadPage() {
  const release = await fetchLatestAndroidRelease();
  const effectiveHref = release.downloadUrl;

  return (
    <>
      <JsonLd
        data={[
          buildWebPageSchema({
            title: 'Download Zookd Messenger Android APK',
            description: 'Latest Android APK release, checksum, and installation instructions.',
            path: '/download',
          }),
          buildBreadcrumbSchema([
            { name: 'Home', path: '/' },
            { name: 'Download APK', path: '/download' },
          ]),
          buildSoftwareApplicationSchema({
            version: release.version,
            downloadUrl: effectiveHref,
          }),
        ]}
      />

      <PageHeader
        breadcrumbs={[{ label: 'Home', href: '/' }, { label: 'Download APK' }]}
        badge={`Latest Release • v${release.version}`}
        title="Download Zookd Messenger for Android"
        description="Install the latest signed Android APK release directly on your device, or launch the Zookd Web client from any desktop or mobile browser."
      />

      <SectionWrapper>
        <PageContainer className="space-y-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Primary APK Download Card */}
            <Card variant="featured" padding="lg" className="lg:col-span-7 space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-primary/15 border border-primary/30 text-primary">
                    <Smartphone className="h-6 w-6" />
                  </div>
                  <div>
                    <h2 className="text-xl font-bold text-foreground">Zookd Messenger Android</h2>
                    <p className="text-xs text-muted-foreground font-mono">
                      {release.fileName} • {release.fileSizeLabel}
                    </p>
                  </div>
                </div>
                <Badge variant="success" dot>
                  Latest v{release.version}
                </Badge>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
                <div className="rounded-md bg-muted/50 p-3">
                  <div className="text-muted-foreground">Version</div>
                  <div className="font-semibold text-foreground mt-0.5">v{release.version} (Build {release.buildNumber})</div>
                </div>
                <div className="rounded-md bg-muted/50 p-3">
                  <div className="text-muted-foreground">Requirement</div>
                  <div className="font-semibold text-foreground mt-0.5">{release.minAndroid}</div>
                </div>
                <div className="rounded-md bg-muted/50 p-3 col-span-2 sm:col-span-1">
                  <div className="text-muted-foreground">Release Date</div>
                  <div className="font-semibold text-foreground mt-0.5">{release.releaseDate}</div>
                </div>
              </div>

              {!release.hasLocalBinary && !release.hasRemoteBinary && (
                <Alert variant="warning" title="Release Binary Configuration">
                  Upload your built APK to Neon Object Storage (<code className="font-mono">pnpm apk:upload</code>) or set{' '}
                  <code className="font-mono">NEXT_PUBLIC_APK_DOWNLOAD_URL</code> so this button downloads directly.
                </Alert>
              )}

              <div className="flex flex-wrap gap-3">
                <Button variant="primary" size="lg" href={effectiveHref} download={release.fileName}>
                  <Download className="h-4 w-4" />
                  Download Latest APK ({release.fileSizeLabel})
                </Button>
                <Button variant="outline" size="lg" href={siteConfig.webAppUrl} external>
                  <Globe className="h-4 w-4" />
                  Open Web App Instead
                </Button>
              </div>
            </Card>

            {/* Changelog & Install Guide */}
            <div className="lg:col-span-5 space-y-5">
              <Card variant="default" className="space-y-4">
                <CardHeader>
                  <CardTitle className="text-base">What’s New in v{release.version}</CardTitle>
                  <CardDescription>
                    {release.releaseTitle || 'Latest enhancements included in this Android build.'}
                  </CardDescription>
                </CardHeader>
                {release.features.length > 0 && (
                  <ul className="space-y-2.5 text-xs text-foreground">
                    {release.features.map((item) => (
                      <li key={item} className="flex items-start gap-2">
                        <CheckCircle2 className="h-4 w-4 text-primary shrink-0 mt-0.5" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                )}
                {release.fixes.length > 0 && (
                  <div className="pt-2 border-t border-border/60 space-y-2">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Bug Fixes &amp; Improvements
                    </div>
                    <ul className="space-y-2 text-xs text-foreground">
                      {release.fixes.map((fix) => (
                        <li key={fix} className="flex items-start gap-2">
                          <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
                          <span>{fix}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </Card>

              <Card variant="default" className="space-y-3">
                <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
                  <ShieldCheck className="h-4 w-4 text-primary" />
                  Android Installation Steps
                </div>
                <ol className="list-decimal list-inside space-y-1.5 text-xs text-muted-foreground leading-relaxed">
                  <li>Tap <strong className="text-foreground">Download Latest APK</strong> above.</li>
                  <li>Open the downloaded <code className="font-mono text-foreground">.apk</code> from your notification shade or Files app.</li>
                  <li>If prompted, allow <strong className="text-foreground">Install unknown apps</strong> for your browser.</li>
                  <li>Sign up with your phone number and tap <strong className="text-foreground">Request Subscription</strong> to activate access.</li>
                </ol>
              </Card>
            </div>
          </div>
        </PageContainer>
      </SectionWrapper>
    </>
  );
}
