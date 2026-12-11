import type { Metadata } from 'next';
import { siteConfig } from '@/config/site';

export interface PageMetadataInput {
  title: string;
  description: string;
  path?: string;
  keywords?: string[];
  noIndex?: boolean;
  image?: string;
}

export function generatePageMetadata({
  title,
  description,
  path = '/',
  keywords = [],
  noIndex = false,
  image = siteConfig.ogImage,
}: PageMetadataInput): Metadata {
  const canonicalUrl = new URL(path, siteConfig.url).toString();
  const fullTitle = path === '/' ? `${siteConfig.name} — ${title}` : `${title} | ${siteConfig.name}`;

  return {
    title: fullTitle,
    description,
    keywords: [
      'Zookd Messenger',
      'end-to-end encrypted messenger',
      'private messaging app',
      'WebRTC audio calling',
      'LiveKit SFU',
      'Android messenger APK',
      ...keywords,
    ],
    alternates: {
      canonical: canonicalUrl,
    },
    robots: noIndex
      ? { index: false, follow: false }
      : { index: true, follow: true },
    openGraph: {
      type: 'website',
      url: canonicalUrl,
      title: fullTitle,
      description,
      siteName: siteConfig.name,
      images: [
        {
          url: image,
          width: 1200,
          height: 630,
          alt: title,
        },
      ],
    },
    twitter: {
      card: 'summary_large_image',
      title: fullTitle,
      description,
      images: [image],
    },
  };
}
