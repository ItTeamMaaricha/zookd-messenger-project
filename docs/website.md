# Zookd Messenger Product Website & Android APK Download Hub (`apps/website`)

The Zookd Messenger Product Website (`apps/website`, port `3002`) is a **Next.js 15 App Router** marketing, product architecture, and Android APK distribution portal built around a centralized design system, reusable UI library, and data-driven templates.

---

## 1. Routes & Pages

| Route | Rendering | Purpose |
| :--- | :--- | :--- |
| `/` | Static (RSC) | Product hero, key metrics, feature overview, Subscription Onboarding steps, comparison table, FAQ & CTA |
| `/features` | Static (RSC) | Platform capabilities directory |
| `/features/[slug]` | SSG (`generateStaticParams`) | Data-driven user feature deep-dive (`e2ee-messaging`, `voice-calling`, `media-sharing`, `friend-first-privacy`, `cross-platform-sync`, `account-deletion`) |
| `/security` | Static (RSC) | X3DH, Double Ratchet, Group Sender Keys, AES-256-GCM media & Zero-PII deletion overview |
| `/download` | Dynamic (SSR + Fallback) | Fetches live APK release size, version & date from Neon Object Storage via Backend (`GET /api/v1/releases/apk`) |
| `/api/download/apk` | Route Handler | Redirects visitors to Neon Object Storage presigned APK URL (`GET /api/v1/releases/apk/download`), or streams local binary if present |
| `/pricing` | Static (RSC) | Subscription & onboarding plans (1 Month, 1 Year, Custom) |
| `/contact` | Static + Client Form | Client inquiry & demo request form (`React Hook Form` + `Zod`) |
| `/components` | Static (`noIndex`) | Internal UI Design System & variant showcase |
| `/sitemap.xml` & `/robots.txt` | Metadata Routes | Automated search engine indexing & canonical sitemap |

---

## 2. Centralized Design System & Reusable Architecture

- **Theme Configuration**: [`apps/website/src/config/theme.ts`](../apps/website/src/config/theme.ts) & [`apps/website/src/styles/theme.css`](../apps/website/src/styles/theme.css) define a crisp **Light Theme** via CSS custom properties (`--primary`, `--secondary`, `--accent`, `--background`, `--foreground`, `--card`, `--muted`, `--border`, `--success`, `--warning`, `--destructive`) with `prefers-reduced-motion` support and Tailwind-only animations (`float-slow`, `wave-bar`).
- **UI Component Library (`src/components/ui/`)**: CVA-powered `Button`, `Badge`, `Card`, `Input`, `Textarea`, `Label`, `Alert`, `Accordion`, `Tabs`, `Breadcrumb`, `CodeBlock`, `Separator`, `Skeleton`, `Spinner`, `Avatar`, `Progress`, and `Table`.
- **Reusable Sections (`src/components/sections/`)**: `HeroSection`, `PageHeader`, `FeaturesSection`, `AnimatedFeatureHighlights`, `InteractivePreviewSection`, `ImageTextSection`, `UseCasesSection`, `StatisticsSection`, `ProcessSection`, `ComparisonSection`, `FAQSection`, `CTASection`, and `ContactForm`.
- **SEO & Structured Data**:
  - [`src/lib/seo/metadata.ts`](../apps/website/src/lib/seo/metadata.ts): `generatePageMetadata()` with canonical URLs, Open Graph, Twitter cards, and robots directives.
  - [`src/lib/seo/jsonld/index.ts`](../apps/website/src/lib/seo/jsonld/index.ts): `Organization`, `WebSite`, `WebPage`, `BreadcrumbList`, `SoftwareApplication`, and `FAQPage` JSON-LD generators.

---

## 3. Publishing the Latest Android APK (Neon Object Storage + Presigned URL)

Because release Android APKs (~135 MB) exceed GitHub's 100 MB per-file push limit and add unnecessary bloat to Vercel deployments, Zookd Messenger stores the latest release APK in **Neon Object Storage** (`uploads` bucket, key `releases/zookd-messenger-latest.apk`) and serves visitors via short-lived **302 presigned download redirects**:

```text
Visitor clicks Download on Website (/download)
  └─> Website GET /api/download/apk (302)
        └─> Render Backend GET /api/v1/releases/apk/download (302, 1h presigned URL)
              └─> Neon Object Storage streams APK directly to visitor
```

### Publishing a New APK Release

1. **Recommended — Neon Object Storage + Neon Postgres (`pnpm apk:upload`)**:
   After building `apps/mobile/android/app/build/outputs/apk/release/app-release.apk`, run from the monorepo root:
   ```bash
   pnpm apk:upload
   ```
   This uploads the APK in resilient 8 MB S3 multipart chunks to `releases/android/zookd-messenger-v<version>-b<code>.apk`, copies it to `releases/zookd-messenger-latest.apk`, upserts the Neon PostgreSQL `AppRelease` record (`versionName`, `versionCode`, `features`, `fixes`, `releaseNotes`, `sha256`), and creates `APP_UPDATE` notifications for users. Both `/download` (live version, build number, size, date, features & fixes — without raw SHA-256) and `/api/download/apk` update automatically with zero Git commits or Vercel/Render redeploys needed.
2. **Option B — External Release URL**:
   Set `NEXT_PUBLIC_APK_DOWNLOAD_URL` (e.g. an EAS or GitHub Release `.apk` URL), `NEXT_PUBLIC_APK_VERSION`, and `NEXT_PUBLIC_APK_SIZE` in `apps/website/.env.local` or Vercel environment variables.
3. **Option C — Local Dev Override**:
   Placing an APK at `apps/website/public/downloads/zookd-messenger-latest.apk` overrides remote lookup in local development (ignored by `.gitignore`).

---

## 4. Running Locally & Deploying

```bash
# Run locally on http://localhost:3002
pnpm dev:website

# Typecheck & build for production
pnpm --filter @messenger/website typecheck
pnpm build:website
```

- **Vercel Deployment**: Create a project with **Root Directory** `apps/website`, **Framework Preset** `Next.js`, and set `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_WEB_APP_URL`, `NEXT_PUBLIC_API_URL`, and `NEXT_PUBLIC_APK_DOWNLOAD_URL`.
