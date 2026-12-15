# Project-Wide Development, UI/UX & Component Architecture Guidelines

> **Ecosystem-Wide Engineering & UI/UX Standard**  
> This document defines the mandatory UI/UX, reusable component architecture, layout standardization, cross-platform consistency, accessibility, motion, performance, and workflow standards across **every application** in **Zookd Messenger**.  
> **Note on Theming & Colors:** Color palettes, Light/Dark/System appearance modes, surface tokens, and CSS theme variables are intentionally maintained in a separate dedicated document: **[Theming & Project-Wide Design Tokens Guide (`docs/theming.md`)](./theming.md)**.

---

## 1. Project Overview

Zookd Messenger is a multi-platform software ecosystem consisting of four interconnected applications powered by shared contracts and a unified PostgreSQL + Express + Socket.IO backend:

| Application | Location | Stack | Primary Role |
| :--- | :--- | :--- | :--- |
| **Public Website** | [`apps/website`](../apps/website) | Next.js 15 App Router, TypeScript, Tailwind CSS | Public product showcase, feature documentation, SEO/JSON-LD, contact intake, and Android APK download hub |
| **Admin Control Panel** | [`apps/admin`](../apps/admin) | Next.js 15 App Router, TypeScript, Tailwind CSS | Operations, RBAC team roles, user & friend-limit controls, subscription verification, OTP monitor, live debug console, and audit trails |
| **Web Application** | [`apps/web`](../apps/web) | React 18, Vite, Tailwind CSS | Primary browser messenger client (chats, E2EE, media/voice notes, WebRTC/SFU audio calls, friend management, settings) |
| **Mobile Application** | [`apps/mobile`](../apps/mobile) | React Native, Expo SDK 52, Expo Router | Native Android & iOS messenger client with Material You navigation, touch gestures, E2EE, encrypted media, and live audio calling |
| **Shared Logic & SDK** | [`packages/shared`](../packages/shared), [`packages/api-client`](../packages/api-client) | TypeScript, Zod, Axios, Noble Crypto | Shared types, Zod schemas, constants (`BRAND_CONFIG`), E2EE crypto primitives, and REST client SDK (mirrored into `apps/web/src/shared` and `apps/web/src/api-client` for Vercel) |

**CRITICAL RULE:** This is an existing, working production project. Do **not** rebuild the project, replace its architecture, or unnecessarily rewrite working business logic. Inspect the existing codebase first, understand its conventions, and refine/standardize while preserving all existing functionality.

---

## 2. Core Objective: One Unified Design Language

All four applications belong to one product ecosystem (`Zookd Messenger`) and must share a recognizable, cohesive identity and user experience.

### Maintain Consistency In
- **Brand Identity & Naming**: Centralized in [`BRAND_CONFIG`](../packages/shared/src/constants/brand.ts) and implemented via [`BrandLogo`](../apps/web/src/components/brand/BrandLogo.tsx) (Web), [`BrandLogo`](../apps/mobile/components/BrandLogo.tsx) (Mobile), [`ZookdAdminLogo`](../apps/admin/src/components/ZookdAdminLogo.tsx) (Admin), and [`BrandMark`](../apps/website/src/components/layout/BrandMark.tsx) (Website).
- **Typography & Hierarchy**: Clear display headings, section headings, body copy, labels, and captions.
- **Spacing, Radii & Elevation**: Restraint-first flat/tonal hierarchy with `1px` hairline borders, controlled radii, and minimal visual clutter (no generic AI gradients, excessive glassmorphism, or decorative noise).
- **Interactive Controls**: Uniform button hierarchy, form field layouts, validation feedback, status indicators, and empty/loading/error states.
- **Accessibility & Motion**: Accessible focus rings, semantic roles/ARIA labels, touch-friendly hit targets, and reduced-motion support.

### Respect Platform Conventions
Consistency does **not** mean forcing identical desktop layouts onto mobile screens:
- **Public Website (`apps/website`)**: Prioritize presentation, conversion clarity, semantic HTML, responsive grids, and SEO.
- **Admin Control Panel (`apps/admin`)**: Prioritize information density, operational clarity, RBAC safety, filterable data tables, and keyboard/screen-reader usability.
- **Web Application (`apps/web`)**: Desktop-friendly 3-column messenger layout (`SidebarRail`, `ChatList`, `ChatWindow`) collapsing gracefully on narrow viewports.
- **Mobile Application (`apps/mobile`)**: Native navigation stacks/tabs (`MaterialYouTabBar`), safe-area insets, gesture-friendly viewers, bottom sheets, and platform-idiomatic touch interactions.

---

## 3. Centralized Design Tokens (Non-Color Layout Tokens & Theme Separation)

- **Color Palettes, Dark/Light/System Modes & CSS Variables**: Managed exclusively in **[`docs/theming.md`](./theming.md)** (`packages/shared/src/constants/brand.ts`, `apps/website/src/config/theme.ts` + `src/styles/theme.css`, `apps/admin/src/config/theme.ts` + `src/styles/theme.css`, `apps/web/src/index.css`, and `apps/mobile/lib/theme.tsx`).
- **Structural & Layout Tokens**: Standardize typography scales, spacing scales, border widths (`1px` hairline standard), border radius scales (`--radius-sm`, `--radius-md`, `--radius-lg`, `--radius-xl`), component heights, icon sizes, container widths, breakpoints, transition durations, and z-index layers centrally per platform rather than inventing arbitrary pixel values inside individual screens.

Do not duplicate design constants unnecessarily across files—reference centralized config tokens or theme hooks everywhere.

---

## 4. Strict Reusable Component Architecture

**Mandatory Rule:** Never independently style or rebuild common UI primitives (buttons, badges, cards, inputs, dialogs, tables, alerts, empty states) inline inside pages or screens.

Before creating any component:
1. Search the target application's UI library for an existing component.
2. Check whether it already supports the needed behavior or layout.
3. Reuse it directly if it does.
4. Extend it cleanly via typed variants/props (using CVA or typed style variants) if a new visual state is genuinely required.
5. Only introduce a new component when no suitable primitive exists.

### Web & Next.js Component Libraries

- **Public Website (`apps/website/src/components/ui/`)**:
  - `Accordion`, `Alert`, `Badge`, `Breadcrumb`, `Button`, `Card`, `CodeBlock`, `Input`, `Tabs`, and layout/typography primitives (`Primitives.tsx`), composed with [`src/components/sections/*`](../apps/website/src/components/sections/index.ts) and [`src/components/layout/*`](../apps/website/src/components/layout).
- **Admin Control Panel (`apps/admin/src/components/ui/`)**:
  - Standardized via CVA (`apps/admin/src/lib/cva.ts`): `Alert`, `Avatar`, `Badge`, `Breadcrumb`, `Button`, `Card`, `ConfirmDialog`, `DataTable`, `Dialog`, `EmptyState`, `Field`, `InfoTile`, `Input`, `Textarea`, `Select`, `Switch`, `Progress`, `Skeleton`, `Spinner`, `Table`, `Tabs`, plus shared section components (`AdminShell`, `PageHeader`, `FilterBar`, `StatCard`, `StatusBadge`).
- **Web Messenger (`apps/web/src/components/`)**:
  - Modular domain and shared UI components (`SidebarRail`, `ChatList`, `ChatWindow`, `MediaViewerModal`, `ContactProfileModal`, `AudioCallModal`, `AuthScreen`, `SubscriptionGate`, `SettingsModal`, `AvatarCropModal`, `FriendsModal`, `NewGroupModal`, `BrandLogo`, `ErrorBoundary`, `ui/LoadingSkeleton`).

### React Native Component Library (`apps/mobile/components/`)

Keep React Native UI components strictly native—**never** import web-only DOM/HTML/CSS elements into `apps/mobile`:
- `BrandLogo` — Centralized SVG/vector brand identity consuming `MobileThemeProvider` palette.
- `MaterialYouTabBar` — Material 3 bottom navigation bar with animated tonal active pills and Android ripple feedback.
- `LoadingSkeleton` — Theme-aware animated shimmer skeletons (`ChatListSkeleton`, `ContactListSkeleton`, `ChatMessagesSkeleton`) and bouncing `AnimatedLoadingDots` wave indicators.
- `CustomDialog` — Global theme-aware Material You modal dialog (`CustomDialogHost` + `showAlert()`) with semantic status icons (`Success`, `Error`, `Warning`, `Info`) and styled pill actions replacing native OS `Alert.alert` popups.
- `MediaViewerModal` — Gesture-enabled zoom/pan image viewer, video player, waveform audio player, and document reader modal.
- `ContactProfileModal` — Contact info, shared media/docs/links, privacy actions, and E2EE 60-digit safety verification sheet.
- `AvatarCropModal` — Interactive avatar crop/position modal (`expo-image-picker` + `expo-image-manipulator`).
- `SubscriptionGate` — Subscription lock/request gate preserving native safe areas and theme tokens.

As additional mobile primitives are extracted (buttons, text inputs, badges, bottom sheets, empty states, dividers, list rows), place them in `apps/mobile/components/ui/` and consume `useMobileTheme()` (`palette`) consistently across screens.

### Component Variants & Ownership
- Support standard variants (e.g., `Button`: `primary`, `secondary`, `outline`, `ghost`, `destructive`, `soft`, `link`, `icon`; `Badge` / `StatusBadge`: semantic `success`, `warning`, `destructive`, `info`, `neutral`, `primary`; `Card`: `default`, `outlined`, `elevated`, `interactive`, `compact`; `Input`: `default`, `error`, `disabled`, prefix/suffix/icon slots) without creating separate parallel component files.
- Keep **design tokens, validation schemas, types, API contracts, and business logic** shared in `@messenger/shared` and `@messenger/api-client`, while keeping **platform presentation components** separated cleanly by platform.

---

## 5. Shared Layouts and Application Structures

Each application must wrap its routes in consistent layout shells:

| Application | Standardized Layout & Structural Elements |
| :--- | :--- |
| **Public Website (`apps/website`)** | `SiteHeader` (responsive mobile drawer + desktop nav), `PageContainer`, `PageHeader` / `Breadcrumb`, reusable page sections (`HeroSection`, `FeaturesSection`, `ComparisonSection`, `InteractivePreviewSection`, `PlatformShowcaseStrip`, `ProcessSection`, `StatisticsSection`, `UseCasesSection`, `FAQSection`, `CTASection`, `ContactForm`), and `SiteFooter` |
| **Admin Control Panel (`apps/admin`)** | `AdminShell` (collapsible/mobile-drawer grouped navigation sidebar + top header), `PageHeader` (breadcrumbs, title, description, actions), `StatCard` grids, `FilterBar`, `DataTable`, standardized `Dialog`/`ConfirmDialog`, and RBAC-aware section visibility |
| **Web Messenger (`apps/web`)** | Authenticated 3-column shell (`SidebarRail` + `ChatList` + `ChatWindow`), unauthenticated `AuthScreen` container, `SubscriptionGate` lock screen, and consistent modal overlays (`SettingsModal`, `FriendsModal`, `NewGroupModal`, `ContactProfileModal`, `MediaViewerModal`, `AudioCallModal`) |
| **Mobile App (`apps/mobile`)** | Expo Router root stack + `SafeAreaProvider` (`app/_layout.tsx`), `MaterialYouTabBar` tab layout (`app/(tabs)/_layout.tsx`), consistent screen headers (`headerShadowVisible: false`), scrollable list containers, floating action buttons (`borderRadius: 16` squircle), incoming-call banner, and modal sheets |

---

## 6. Cross-Application Design Consistency

When a feature spans multiple applications, maintain consistent terminology, states, validation rules, and workflows:
- **Subscription Lifecycle**: Same status model (`NONE`, `REQUESTED`, `ACTIVE`, `EXPIRED`, `DISABLED`), lock-screen messaging, and instant Socket.IO `subscription:updated` unlock/lock across Web, Mobile, and Admin.
- **Friend Limit & Requests**: Same default `maxFriends` (100, admin-editable via `PATCH /api/v1/admin/users/:id/friend-limit`), same `PENDING_SENT` / `PENDING_RECEIVED` / `ACCEPTED` states, same **Accept / Decline / Block** controls inside chat, and same limit-reached explanations across Web, Mobile, and Admin.
- **Privacy & Profile**: Same `phoneNumberPrivacy` (`EVERYONE`, `FRIENDS_ONLY`, `NOBODY`), `lastSeenPrivacy`, `readReceipts`, `@username` availability rules, and 60-digit Safety Numbers across Web, Mobile, and Admin.
- **Messaging & Media**: Same 15-minute text-only edit window (`MESSAGE_EDIT_WINDOW_MINUTES`), unified **Delete for me / Delete for everyone (24h)** dialog, interactive 24-bar audio waveforms, pinch/wheel-zoomable media modal viewers, and 3-state delivery ticks (`✓`, `✓✓`, blue `✓✓`) on Web and Mobile.
- **Status Badges & Actions**: Green/emerald for active/verified, amber for pending/expiring, rose/red for destructive/disabled/failed, sky/blue for informational states, and slate/muted for inactive states.

---

## 7. Shared Business Logic, API Contracts, and Data Consistency

- **Single Source of Truth**:
  - Backend ([`backend/`](../backend)) enforces all permissions, subscription gates, rate limits, E2EE envelopes, friend limits, and message edit/delete windows. Never rely solely on frontend UI hiding for security.
  - Shared contracts live in [`packages/shared`](../packages/shared) (`types`, `schemas`, `constants`, `crypto`) and [`packages/api-client`](../packages/api-client).
  - Remember: whenever editing `packages/shared/` or `packages/api-client/`, mirror changes into `apps/web/src/shared/` and `apps/web/src/api-client/` so standalone Vercel builds remain green.
- **Authentication & Session Consistency**:
  - Persist JWT refresh flow, clean logout, and immediate eviction on account deletion (`account:deleted`) or suspension consistently across Web (`localStorage`), Admin (`localStorage`), and Mobile (`expo-secure-store` + Web fallback).
- **Real-Time Synchronization**:
  - All critical state mutations emit typed Socket.IO events (`SOCKET_EVENTS`) so Web, Mobile, and Admin reflect changes immediately without page reloads.

---

## 8. Responsive Design and Platform-Specific UX

### Website, Admin & Web Messenger
Must work cleanly across `320px` / `360px` / `375px` / `414px` small mobile screens, `640px–768px` tablets, `1024px–1440px` laptops/desktops, and `1920px+` ultra-wide displays:
- Zero unintended horizontal page overflow (`overflow-x-hidden` on page shells; scoped `overflow-x-auto` only inside table wrappers).
- Collapsible drawer navigation on mobile (`AdminShell`, `SiteHeader`), stacked action toolbars, and touch-friendly button/tap hit areas (`>= 40–44px`).
- Never depend on fixed pixel widths that clip smaller viewports.

### React Native Mobile App (`apps/mobile`)
- Respect safe areas (`react-native-safe-area-context`), notches, and Android system navigation bars.
- Handle keyboard avoidance cleanly (`KeyboardAvoidingView` / composer positioning).
- Support pull-to-refresh on primary lists, smooth scroll/virtualized lists (`FlatList` / `ScrollView` with proper keys), offline/reconnecting banners, and Android/iOS platform differences (e.g., `10.0.2.2` host rewrite on Android emulator, `expo-secure-store`, native WebRTC permissions).

---

## 9. Forms and Validation Standards

Standardize all forms across platforms:
- Always pair inputs with clear labels, required markers where appropriate, helper text, inline validation errors, disabled states, and loading indicators on submission buttons.
- Reuse shared **Zod** schemas from `@messenger/shared` (`registerSchema`, `loginPasswordSchema`, `updateProfileSchema`, `updateAppearanceSchema`, `createGroupSchema`, etc.) and `apps/website` / `apps/admin` React Hook Form / Zod validators.
- Handle empty inputs, invalid formats (e.g., E.164 phone numbers via `formatToE164`), API validation/conflict errors (`MessengerApiClient.extractError()`), network errors, duplicate-click prevention (`isSubmitting`), and visible success feedback.

---

## 10. Tables, Lists, and Data Presentation

- **Web & Admin**: Use the centralized `DataTable` / `Table` components (`apps/admin/src/components/ui/data-table.tsx`) paired with `FilterBar`, search inputs, sortable headers, loading skeletons/spinners, empty states (`EmptyState`), error alerts (`Alert`), and pagination rather than per-page `<table>` implementations.
- **React Native**: Use mobile-native `FlatList` / `ScrollView` card rows, chip filters, search bars, and bottom-sheet/modal action menus—never cram multi-column desktop tables onto narrow mobile screens.

---

## 11. Navigation and Interaction Standards

- Every interactive control must have clear hover (web), focus-visible, active/pressed (mobile ripple/opacity), disabled, and loading states.
- Use consistent Lucide icons (`lucide-react` on web/Next.js, `@expo/vector-icons` / `lucide-react-native` conventions on mobile) and predictable labels across routes.
- Eliminate dead buttons, unstyled raw `alert()`/`confirm()` calls where dialogs/toasts belong, and unreachable or broken routes (`not-found.tsx`, `ErrorBoundary`).

---

## 12. Accessibility

### Web / Next.js (`apps/website`, `apps/admin`, `apps/web`)
- Semantic HTML landmarks (`<header>`, `<nav>`, `<main>`, `<footer>`, `<section>`), proper heading hierarchy (`h1` -> `h2` -> `h3`), and `<button>`/`<a>` discipline.
- Full keyboard navigation, visible `:focus-visible` outlines, descriptive `aria-label` attributes on icon-only buttons, dialog focus management (`role="dialog"`, `aria-modal="true"`), and WCAG-compliant contrast ratios.

### React Native (`apps/mobile`)
- Set `accessibilityLabel`, `accessibilityRole`, and `accessibilityState` on icon buttons, tabs, toggles, and media controls.
- Ensure touch targets meet mobile ergonomics (`>= 44x44` hit slop or padding) and high-contrast readable text across both dark and light themes.

---

## 13. Animation and Motion

- **Web (`apps/website`, `apps/admin`, `apps/web`)**: Use **Tailwind CSS transitions and CSS keyframes only** (`transition-colors`, `transition-transform`, subtle hover/focus/modal transitions). Do **not** add heavy external runtime animation libraries like Framer Motion, GSAP, or Lottie.
- **React Native (`apps/mobile`)**: Use native-compatible `Animated` / Reanimated transitions for purposeful interactions (e.g., `MaterialYouTabBar` active pill indicator, modal fades, media zoom gestures).
- Respect `prefers-reduced-motion` (implemented globally in `apps/website/src/styles/theme.css` and honored across transitions) and avoid distracting bounce/floating clutter.

---

## 14. Performance and Code Quality

- **General**: Strict TypeScript, zero duplicated UI blocks, single-purpose components, clean module organization, proper error boundaries, and zero fabricated metrics or mock placeholders in production flows.
- **Next.js (`apps/website`, `apps/admin`)**: Prefer React Server Components and static generation (`generateMetadata`, `generateStaticParams`, JSON-LD) where data is static; isolate `"use client"` to genuinely interactive leaves; optimize images via `next/image` and fonts via `next/font`.
- **Web Messenger (`apps/web`)**: Memoize heavy message/chat list items and avoid redundant socket listener registrations or uncached media decryption loops.
- **React Native (`apps/mobile`)**: Optimize list rendering, avoid JS-thread stalls during E2EE media decryption or audio playback, and clean up native audio/WebRTC listeners on unmount.

---

## 15. Strict Existing Functionality Preservation

Never remove, break, or replace existing functionality while standardizing UI:
- Existing routes, RBAC permissions, Socket.IO real-time listeners, API endpoints, Prisma models, and business constraints (`maxFriends`, subscription locking, E2EE X3DH/Double Ratchet/Sender Keys, text-only 15m edit window, 24h delete-for-everyone, Master Account Deletion).
- Always audit every consumer before refactoring a shared component.
- Never replace real backend-connected features with static mock data.

---

## 16. Standard Implementation Workflow

When modifying UI or components in any part of Zookd Messenger, follow this sequence:

1. **Audit**: Inspect target routes, existing `@/components/ui` / `components/` primitives, state flows, and shared packages (`packages/shared`).
2. **Verify Design Tokens & Theme**: Confirm non-color layout tokens and verify theme colors against **[`docs/theming.md`](./theming.md)** (never hardcode ad-hoc theme colors).
3. **Reuse or Extend Components**: Build/extend shared UI primitives and layout shells first rather than writing custom styles inside page components.
4. **Apply Across Pages/Screens**: Migrate screens incrementally while preserving 100% of API, Socket.IO, validation, and permission behavior.
5. **Responsive & Accessibility Pass**: Check `320px`/`375px` mobile widths, `768px` tablet, `1280px+` desktop, keyboard navigation, and React Native device layouts.
6. **Verify & Sync Docs**: Run `pnpm typecheck`, `pnpm build` (including standalone `apps/web` build if shared code changed), `pnpm test`, and update [`docs/IMPLEMENTATION_STATUS.md`](./IMPLEMENTATION_STATUS.md) and affected docs.

---

## 17. Anti-Patterns to Avoid

- Hardcoding duplicate button, card, badge, input, modal, or table markup across pages.
- Defining ad-hoc hex colors in page components instead of using the centralized theme system ([`docs/theming.md`](./theming.md)).
- Putting theme/color definitions inside component files when `theme.ts` / `theme.css` / `brand.ts` owns them.
- Breaking standalone `apps/web` Vercel builds by forgetting to sync `packages/shared` / `packages/api-client` mirrors or introducing `workspace:*` dependencies into `apps/web`.
- Importing browser DOM/CSS APIs into React Native (`apps/mobile`).
- Shipping desktop tables directly onto small mobile viewports without responsive containers or native list adaptations.
- Adding Framer Motion/GSAP on web or unrequested features (e.g., Stories/Status or Video Calling) that violate [`AGENTS.md`](../AGENTS.md).

---

## 18. Cross-References & Related Documentation

- **[Theming & Project-Wide Design Tokens (`docs/theming.md`)](./theming.md)** — Centralized color tokens, Light/Dark/System modes, 6 accent presets, and CSS variables across all apps.
- **[Admin Panel & RBAC Guide (`docs/admin-panel.md`)](./admin-panel.md)** — `apps/admin` operations, RBAC roles, subscriptions, and live debug console.
- **[Product Website & APK Hub (`docs/website.md`)](./website.md)** — `apps/website` architecture, UI playground (`/components`), SEO/JSON-LD, and APK distribution.
- **[Project Instructions (`AGENTS.md`)](../AGENTS.md)** — Product rules, monorepo/Vercel sync rules, and verification requirements.
