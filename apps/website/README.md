# Zookd Messenger — Product Website (`@messenger/website`)


Next.js 15 App Router marketing website, feature documentation hub, and Android APK distribution portal for **Zookd Messenger**.

## Quick Start

```bash
# From monorepo root
pnpm dev:website       # http://localhost:3002
pnpm build:website     # Production build
```

## Key Directories

- `src/config/` — `theme.ts`, `site.ts`, `navigation.ts`
- `src/styles/theme.css` — Centralized CSS custom property design tokens
- `src/components/ui/` — CVA-powered reusable UI component library (`/components` showcase)
- `src/components/sections/` — Reusable page sections (`HeroSection`, `FeaturesSection`, `ProcessSection`, `FAQSection`, etc.)
- `src/data/` — Strongly typed data sources (`features.ts`, `releases.ts`, `faqs.ts`)
- `src/lib/seo/` — `generatePageMetadata()` & `jsonld/` schema.org builders
- `public/downloads/` — Place `zookd-messenger-latest.apk` here to serve the latest Android APK directly via `/api/download/apk`

See [`../../docs/website.md`](../../docs/website.md) for full documentation.
