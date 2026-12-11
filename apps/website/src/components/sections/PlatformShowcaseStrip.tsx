import React from 'react';
import { Download, Globe, Lock, Smartphone } from 'lucide-react';
import { Badge, Button, Card } from '@/components/ui';
import { PageContainer, SectionWrapper } from '@/components/layout/PageContainer';
import { siteConfig } from '@/config/site';

export function PlatformShowcaseStrip() {
  return (
    <SectionWrapper className="bg-card border-y border-border">
      <PageContainer className="space-y-8">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="space-y-2 max-w-2xl">
            <Badge variant="primary" dot>
              Available Everywhere
            </Badge>
            <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground">
              One Encrypted Identity Across Android, Web &amp; iOS
            </h2>
            <p className="text-sm sm:text-base text-muted-foreground">
              Download the latest signed Android APK or launch the Web App instantly—your chats, themes, and contacts
              stay in sync.
            </p>
          </div>
          <Button variant="primary" size="md" href="/download">
            <Download className="h-4 w-4" />
            Download APK v{siteConfig.apkVersion}
          </Button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {/* Android Card */}
          <Card variant="elevated" className="space-y-4 transition-transform duration-300 hover:-translate-y-1">
            <div className="flex items-center justify-between">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/15 text-primary">
                <Smartphone className="h-5 w-5" />
              </div>
              <Badge variant="success" dot>
                APK v{siteConfig.apkVersion}
              </Badge>
            </div>
            <div>
              <h3 className="text-base font-semibold text-foreground">Android App (Direct APK)</h3>
              <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
                Hardware-backed SecureStore E2EE keys, pinch-to-zoom viewer, voice waveforms, and HD audio calls.
              </p>
            </div>
            <div className="rounded-md bg-muted/60 px-3 py-2 text-[11px] font-mono text-foreground flex items-center justify-between">
              <span>Android 8.0+</span>
              <span className="text-primary font-semibold">{siteConfig.apkSize}</span>
            </div>
          </Card>

          {/* Desktop Web Card */}
          <Card variant="elevated" className="space-y-4 transition-transform duration-300 hover:-translate-y-1">
            <div className="flex items-center justify-between">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-accent/15 text-accent">
                <Globe className="h-5 w-5" />
              </div>
              <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-primary">
                <span className="relative flex h-2 w-2">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-primary opacity-75" />
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-primary" />
                </span>
                Instant Web Access
              </span>
            </div>
            <div>
              <h3 className="text-base font-semibold text-foreground">Desktop &amp; Mobile Web</h3>
              <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
                3-column WhatsApp-inspired layout with Drag-and-Drop 50 MB uploads, CSV tables, and WebRTC audio.
              </p>
            </div>
            <div className="rounded-md bg-muted/60 px-3 py-2 text-[11px] font-mono text-foreground flex items-center justify-between">
              <span>Chrome / Edge / Safari</span>
              <span className="text-primary font-semibold">No Install</span>
            </div>
          </Card>

          {/* Security Sync Card */}
          <Card variant="elevated" className="space-y-4 transition-transform duration-300 hover:-translate-y-1">
            <div className="flex items-center justify-between">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/15 text-primary">
                <Lock className="h-5 w-5" />
              </div>
              <Badge variant="soft">AES-256-GCM</Badge>
            </div>
            <div>
              <h3 className="text-base font-semibold text-foreground">Synchronized Device Keys</h3>
              <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
                Per-device encrypted envelopes with 60-digit Safety Numbers and one-tap remote device revocation.
              </p>
            </div>
            <div className="rounded-md bg-muted/60 px-3 py-2 text-[11px] font-mono text-foreground flex items-center justify-between">
              <span>X3DH + Double Ratchet</span>
              <span className="text-success font-semibold">Verified</span>
            </div>
          </Card>
        </div>
      </PageContainer>
    </SectionWrapper>
  );
}
