import type { MetadataRoute } from 'next';
import { siteConfig } from '@/config/site';
import { FEATURES_DATA } from '@/data/features';

export default function sitemap(): MetadataRoute.Sitemap {
  const staticRoutes = ['', '/features', '/security', '/download', '/pricing', '/contact'];
  const featureRoutes = FEATURES_DATA.map((f) => `/features/${f.slug}`);

  return [...staticRoutes, ...featureRoutes].map((route) => ({
    url: `${siteConfig.url}${route}`,
    lastModified: new Date(),
    changeFrequency: route === '/download' ? 'weekly' : 'monthly',
    priority: route === '' ? 1 : route === '/download' ? 0.9 : 0.8,
  }));
}
