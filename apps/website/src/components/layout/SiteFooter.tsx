import React from 'react';
import Link from 'next/link';
import { footerNavigation } from '@/config/navigation';
import { siteConfig } from '@/config/site';
import { BrandMark } from './BrandMark';
import { PageContainer } from './PageContainer';
import { Separator } from '@/components/ui';

export function SiteFooter() {
  return (
    <footer className="border-t border-border bg-card/50">
      <PageContainer className="py-12 sm:py-16">
        <div className="grid grid-cols-1 gap-10 md:grid-cols-4">
          <div className="space-y-3">
            <BrandMark size={30} />
            <p className="text-xs text-muted-foreground leading-relaxed max-w-xs">
              Private cross-platform messaging with X3DH + Double Ratchet encryption, WebRTC &amp; LiveKit audio calls,
              and subscription-controlled onboarding.
            </p>
          </div>

          <FooterColumn title="Product" links={footerNavigation.product} />
          <FooterColumn title="Capabilities" links={footerNavigation.capabilities} />
          <FooterColumn title="Resources" links={footerNavigation.company} />
        </div>

        <Separator className="my-8" />

        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-muted-foreground">
          <p>© {new Date().getFullYear()} {siteConfig.name}. All rights reserved.</p>
          <div className="flex flex-wrap items-center gap-4">
            <Link href="/download" className="hover:text-foreground transition-colors">
              Android APK v{siteConfig.apkVersion}
            </Link>
            <Link href="/security" className="hover:text-foreground transition-colors">
              E2EE Architecture
            </Link>
            <Link href="/contact" className="hover:text-foreground transition-colors">
              {siteConfig.contactEmail}
            </Link>
          </div>
        </div>
      </PageContainer>
    </footer>
  );
}

function FooterColumn({ title, links }: { title: string; links: { label: string; href: string }[] }) {
  return (
    <div className="space-y-3">
      <h4 className="text-xs font-semibold uppercase tracking-wider text-foreground">{title}</h4>
      <ul className="space-y-2">
        {links.map((l) => (
          <li key={l.href}>
            <Link href={l.href} className="text-xs text-muted-foreground hover:text-primary transition-colors">
              {l.label}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
