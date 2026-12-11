import type { Metadata, Viewport } from 'next';
import './globals.css';
import { AdminAuthProvider } from '@/context/AdminAuthContext';
import { AdminThemeProvider } from '@/context/ThemeContext';
import { BRAND_CONFIG } from '@/lib/brand';

export const metadata: Metadata = {
  title: `${BRAND_CONFIG.displayName} — Admin Console`,
  description: `Operations, RBAC, E2EE, Media, Calling & Live Debugging Console for ${BRAND_CONFIG.displayName}`,
  applicationName: `${BRAND_CONFIG.displayName} Admin`,
  icons: {
    icon: [{ url: '/icon.svg', type: 'image/svg+xml' }],
    shortcut: '/icon.svg',
    apple: '/zookd-logo.svg',
  },
  openGraph: {
    type: 'website',
    siteName: BRAND_CONFIG.displayName,
    title: `${BRAND_CONFIG.displayName} — Admin Console`,
    description: BRAND_CONFIG.tagline,
    images: [{ url: '/zookd-logo.svg' }],
  },
  twitter: {
    card: 'summary',
    title: `${BRAND_CONFIG.displayName} — Admin Console`,
    description: BRAND_CONFIG.tagline,
    images: ['/zookd-logo.svg'],
  },
};

export const viewport: Viewport = {
  themeColor: BRAND_CONFIG.colors.primary,
};

const adminSchemaJson = JSON.stringify({
  '@context': 'https://schema.org',
  '@type': 'WebApplication',
  name: `${BRAND_CONFIG.displayName} Admin Console`,
  applicationCategory: 'BusinessApplication',
  operatingSystem: 'Web',
  description: BRAND_CONFIG.tagline,
  image: '/zookd-logo.svg',
  publisher: {
    '@type': 'Organization',
    name: BRAND_CONFIG.company,
    logo: {
      '@type': 'ImageObject',
      url: '/zookd-logo.svg',
    },
  },
});

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-theme="dark" className="dark" suppressHydrationWarning>
      <head>
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: adminSchemaJson }} />
      </head>
      <body className="min-h-screen bg-canvas text-foreground antialiased">
        <AdminThemeProvider>
          <AdminAuthProvider>{children}</AdminAuthProvider>
        </AdminThemeProvider>
      </body>
    </html>
  );
}
