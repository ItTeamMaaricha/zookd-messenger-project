# Project-Wide Theming, Colors & Design Tokens Guide (`System` / `Dark` / `Light` & Multi-App Palettes)

> **Dedicated Theming Specification**  
> This document is the single source of truth for **color palettes, Light/Dark/System appearance modes, surface tokens, and CSS theme variables across the entire Zookd Messenger ecosystem** (`apps/web`, `apps/mobile`, `apps/admin`, and `apps/website`).  
> For component architecture, layout standardization, accessibility, motion, and cross-platform UI/UX rules, see **[Project-Wide UI/UX & Component Architecture Guidelines (`docs/ui-guidelines.md`)](./ui-guidelines.md)**.

Zookd Messenger supports **System (Auto)**, **Dark Mode**, and **Light Mode** paired with **12 curated Primary Accent Colors** (`emerald`, `teal`, `ocean`, `sky`, `indigo`, `violet`, `fuchsia`, `pink`, `rose`, `coral`, `amber`, `slate`) across **all four applications** (`apps/web`, `apps/mobile`, `apps/admin`, and `apps/website`). Messenger users persist their preferences in PostgreSQL across Web and Mobile, while `apps/admin` (defaults to `DARK` + `emerald`) and `apps/website` (defaults to `LIGHT` + `emerald`) persist mode & accent color preferences in `localStorage` and sync dynamically with OS `prefers-color-scheme`. In the UI across all four apps, Theme Mode is presented as clean icon-only controls (`Monitor` / `Moon` / `Sun`) and Accent Colors as visual circular swatches without text labels.

---

## 1. End-to-End Architecture & Data Flow

```mermaid
flowchart LR
    UI["Settings UI (Web SettingsModal / Mobile SettingsScreen)"] -->|Optimistic update| Local["Local Storage (localStorage / expo-secure-store)"]
    OS["OS / Browser Color Scheme (matchMedia / useColorScheme)"] -->|Resolved when SYSTEM| ThemeCtx["ThemeProvider / MobileThemeProvider"]
    UI -->|PATCH /api/v1/users/me/appearance| SDK["MessengerApiClient.updateAppearance()"]
    SDK --> Controller["UsersController.updateAppearance()"]
    Controller -->|Zod updateAppearanceSchema| Service["UsersService.updateAppearance()"]
    Service --> DB[("PostgreSQL user_profiles (themeMode, primaryColor)")]
    DB -->|GET /users/me & Auth login/refresh| ThemeCtx
    ThemeCtx -->|DOM CSS vars / React Native palette| UI
```

### Key Behaviors
- **Zero-Flash Startup**: Both Web (`localStorage`) and Mobile (`expo-secure-store` / `localStorage`) hydrate the last chosen theme (`SYSTEM`, `DARK`, or `LIGHT`) immediately before auth completes.
- **Automatic OS/Device Sync (`SYSTEM`)**: When set to `SYSTEM`, Web listens to `window.matchMedia('(prefers-color-scheme: dark)')` (`change` events) and Mobile reacts via React Native's `useColorScheme()` hook, automatically switching the UI whenever device settings change.
- **Account Sync on Sign-In**: When `getMe`, `loginWithPassword`, `registerWithPassword`, `verifyOtp`, `verifyFirebaseToken`, or `refreshTokens` resolves, the server returns `user.profile.themeMode` and `user.profile.primaryColor`, automatically syncing the active device UI and local cache to match the user's saved preference.
- **Optimistic Switching**: Changing between System/Dark/Light mode or clicking an accent swatch updates all UI surfaces, icons, bubble tails, and brand logos instantaneously while persisting asynchronously to PostgreSQL.

---

## 2. Shared Theme Contracts (`@messenger/shared`)

All color palettes, mode enums, validation schemas, and type definitions live in one shared source of truth:

- **Palette & Helpers**: [`packages/shared/src/constants/brand.ts`](../packages/shared/src/constants/brand.ts)
- **TypeScript Interfaces**: [`packages/shared/src/types/index.ts`](../packages/shared/src/types/index.ts) (`UserProfile.themeMode`, `UserProfile.primaryColor`)
- **Zod Schemas**: [`packages/shared/src/schemas/index.ts`](../packages/shared/src/schemas/index.ts) (`updateProfileSchema`, `updateAppearanceSchema`)
- **Standalone Web Mirror**: Synced into [`apps/web/src/shared/`](../apps/web/src/shared/) for self-contained Vercel builds.

### Available Primary Accent Presets (`THEME_PRIMARY_COLORS` — 12 Curated Colors)

| `id` (`PrimaryColorId`) | Primary | Primary Dark | Primary Light | Dark Mode Outgoing Bubble | Light Mode Outgoing Bubble |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **`emerald`** *(default)* | `#00a884` | `#008069` | `#25d366` | `#005c4b` | `#d9fdd3` |
| **`teal`** | `#0d9488` | `#0f766e` | `#2dd4bf` | `#115e59` | `#ccfbf1` |
| **`ocean`** | `#0284c7` | `#0369a1` | `#38bdf8` | `#0c4a6e` | `#dbeafe` |
| **`sky`** | `#0ea5e9` | `#0284c7` | `#7dd3fc` | `#075985` | `#e0f2fe` |
| **`indigo`** | `#6366f1` | `#4f46e5` | `#818cf8` | `#312e81` | `#e0e7ff` |
| **`violet`** | `#9333ea` | `#7e22ce` | `#a855f7` | `#581c87` | `#f3e8ff` |
| **`fuchsia`** | `#c026d3` | `#a21caf` | `#e879f9` | `#701a75` | `#fae8ff` |
| **`pink`** | `#ec4899` | `#db2777` | `#f472b6` | `#831843` | `#fce7f3` |
| **`rose`** | `#e11d48` | `#be123c` | `#fb7185` | `#881337` | `#ffe4e6` |
| **`coral`** | `#f97316` | `#ea580c` | `#fb923c` | `#7c2d12` | `#ffedd5` |
| **`amber`** | `#d97706` | `#b45309` | `#f59e0b` | `#78350f` | `#fef3c7` |
| **`slate`** | `#64748b` | `#475569` | `#94a3b8` | `#334155` | `#e2e8f0` |

### Surface Tokens (`getThemePalette(mode, primaryColorId)`)

| Token | Dark Mode (`DARK`) | Light Mode (`LIGHT`) | Purpose |
| :--- | :--- | :--- | :--- |
| `bgPanel` | `#131c22` | `#fbfcfd` | Main list, settings, modal, & auth tonal surface |
| `bgChat` | `#0d1419` | `#f2f5f7` | Chat conversation wallpaper canvas |
| `bgHeader` | `#1b262e` | `#f6f8fa` | Top bars, tab bars, cards, & modal containers |
| `bgActive` | `#263540` | `#e3eaef` | Selected chat row & tonal pill state |
| `bgHover` | `#1f2c35` | `#edf2f6` | Subtle list hover background |
| `bgInput` | `#23313b` | `#eef3f6` | Floating pill composer & search input background |
| `bubbleIn` | `#1c2730` | `#ffffff` | Incoming message bubble background |
| `bubbleOut` | `color.bubbleOutDark` | `color.bubbleOutLight` | Outgoing message bubble background |
| `bubbleOutText` | `#e9edef` | `#111b21` | Ensures crisp contrast on both dark & light outgoing bubbles |
| `bubbleOutMuted` | `rgba(255,255,255,0.65)` | `#54656f` | Outgoing timestamps & forwarded subtitles |
| `textPrimary` | `#e9edef` | `#111b21` | Primary readable text |
| `textSecondary` | `#8696a0` | `#54656f` | Subtitles, metadata, & icons |
| `textMuted` | `#667781` | `#667781` | Muted placeholders |
| `border` | `#222e35` | `#d1d7db` | Dividers & card borders |
| `blueCheck` | `#53bdeb` | `#53bdeb` | Read receipt checkmarks |

---

## 3. Database Schema & Backend API

### Prisma Model (`backend/prisma/schema.prisma`)
Stored directly on `UserProfile`:

```prisma
model UserProfile {
  ...
  themeMode     String   @default("DARK")    @db.VarChar(16) // DARK, LIGHT, SYSTEM
  primaryColor  String   @default("emerald") @db.VarChar(32) // emerald, ocean, indigo, violet, rose, amber
  ...
}
```

### API Endpoints
- **`PATCH /api/v1/users/me/appearance`** (Protected by `requireAuth` & `validateRequest(updateAppearanceSchema)`):
  ```json
  // Request Body (either or both fields required; themeMode accepts DARK | LIGHT | SYSTEM)
  {
    "themeMode": "SYSTEM",
    "primaryColor": "ocean"
  }
  ```
  Returns `{ "success": true, "data": { ...UserProfile } }` with updated `themeMode` and `primaryColor`.
- **`PATCH /api/v1/users/me/profile`**: Also accepts optional `themeMode` and `primaryColor` alongside `displayName`, `bio`, `username`, and privacy settings.
- **`GET /api/v1/users/me`** and **Auth responses (`login`, `register`, `refresh`, `verifyOtp`, `verifyFirebaseToken`)**: Include `profile.themeMode` and `profile.primaryColor` via `UsersService.mapProfile()` and `AuthService`.

---

## 4. Web Implementation (`apps/web`)

### CSS Custom Properties + Tailwind `<alpha-value>` Integration
Rather than duplicating dark/light classes across hundreds of JSX tags, Web maps semantic `wa-*` color names in [`apps/web/tailwind.config.js`](../apps/web/tailwind.config.js) to RGB-channel CSS variables:

```js
green: 'rgb(var(--wa-primary-rgb) / <alpha-value>)',
'bubble-out': 'rgb(var(--wa-bubble-out-rgb) / <alpha-value>)',
'bg-panel': 'rgb(var(--wa-bg-panel-rgb) / <alpha-value>)',
```

Using space-separated RGB channels (e.g., `--wa-primary-rgb: 0 168 132`) allows all Tailwind opacity utilities—such as `bg-wa-green/15`, `border-wa-border/70`, and `ring-wa-green/30`—to dynamically track both Dark/Light modes and any chosen Primary Color.

### Key Files
- **[`apps/web/src/index.css`](../apps/web/src/index.css)**: Defines `:root` / `html[data-theme='dark']` and `html[data-theme='light']` surface variables, WhatsApp radial-dot chat wallpapers (`.whatsapp-chat-bg`), and outgoing/incoming CSS border bubble tails (`.wa-bubble-tail-out::after`, `.wa-bubble-tail-in::after`).
- **[`apps/web/src/context/ThemeContext.tsx`](../apps/web/src/context/ThemeContext.tsx)**: Exposes `useTheme()`, subscribes to `window.matchMedia('(prefers-color-scheme: dark)')`, computes `resolvedThemeMode = resolveThemeMode(themeMode, systemPrefersDark)`, updates `data-theme`, `.dark`/`.light` classes, `colorScheme`, and `--wa-primary-*` / `--wa-bubble-out-rgb` CSS variables on `document.documentElement`, and persists updates via `api.updateAppearance()`.
- **[`apps/web/src/components/settings/SettingsModal.tsx`](../apps/web/src/components/settings/SettingsModal.tsx)**: Renders the **Appearance** section (**System**, **Dark**, and **Light** cards + 6-swatch Primary Accent Color grid + Saving/Saved status).
- **[`apps/web/src/components/brand/BrandLogo.tsx`](../apps/web/src/components/brand/BrandLogo.tsx)**: Uses `rgb(var(--wa-primary-rgb))` and `rgb(var(--wa-primary-light-rgb))` in its SVG gradient so even the Zookd logo dynamically adapts to the user's selected accent color.

---

## 5. Mobile Implementation (`apps/mobile`)

### React Native `MobileThemeProvider`
- **[`apps/mobile/lib/theme.tsx`](../apps/mobile/lib/theme.tsx)**: Provides `useMobileTheme()` returning `{ themeMode, resolvedThemeMode, primaryColor, palette, colorOptions, savingAppearance, setThemeMode, setPrimaryColor, setAppearance }`.
  - Listens reactively to OS appearance changes via `useColorScheme()` from `react-native`.
  - Uses `expo-secure-store` on iOS/Android (and `localStorage` on Expo Web) for fast startup hydration.
  - Syncs from `user.profile` automatically and persists changes via `apiClient.updateAppearance()`.
- **[`apps/mobile/app/_layout.tsx`](../apps/mobile/app/_layout.tsx)**: Wraps the app in `<MobileThemeProvider>` and updates `<StatusBar style={palette.isDark ? 'light' : 'dark'} />` alongside Stack header/content colors.
- **[`apps/mobile/app/(tabs)/settings.tsx`](../apps/mobile/app/%28tabs%29/settings.tsx)**: Adds an **APPEARANCE** card with **System / Dark / Light** toggles and the **6 Primary Color** chips.
- All tabs, chat bubbles, auth screens, group creation, call overlay, and `BrandLogo` compute dynamic styles via `useMemo(() => createStyles(palette), [palette])`.

---

## 6. Public Website (`apps/website`) & Admin Console (`apps/admin`) Themes

Both Next.js applications implement the **exact same `SYSTEM` / `DARK` / `LIGHT` mode switching and 6-preset `THEME_PRIMARY_COLORS` accent palette** as Web & Mobile using space-separated RGB CSS custom properties + React Context providers:

| Application | Theme Provider, Config & CSS Tokens | Default Mode & Accent | UI Switcher Location |
| :--- | :--- | :--- | :--- |
| **Public Website** (`apps/website`) | [`apps/website/src/context/ThemeContext.tsx`](../apps/website/src/context/ThemeContext.tsx), [`src/config/theme.ts`](../apps/website/src/config/theme.ts), [`src/styles/theme.css`](../apps/website/src/styles/theme.css) (`html[data-theme='light' \| 'dark']`) | `LIGHT` + `emerald` (`#00a884`) | [`ThemeControls`](../apps/website/src/components/layout/ThemeControls.tsx) in `SiteHeader` (desktop popover + mobile drawer) |
| **Admin Console** (`apps/admin`) | [`apps/admin/src/context/ThemeContext.tsx`](../apps/admin/src/context/ThemeContext.tsx), [`src/config/theme.ts`](../apps/admin/src/config/theme.ts), [`src/styles/theme.css`](../apps/admin/src/styles/theme.css) (`html[data-theme='dark' \| 'light']`) | `DARK` + `emerald` (`#00a884`) | Sidebar quick mode toggle in [`AdminShell`](../apps/admin/src/components/layout/AdminShell.tsx) + full Appearance card in [`/settings`](../apps/admin/src/app/settings/page.tsx) |

> Updating `--primary` or semantic surface tokens in `theme.css` / `theme.ts` or switching modes/accents via `useAdminTheme()` / `useWebsiteTheme()` updates every button, badge, alert, card, dialog, table, and brand mark across that application automatically without editing individual pages.

---

## 7. How to Add a New Primary Color Preset

1. Add the new ID to `PrimaryColorId` and its palette object to `THEME_PRIMARY_COLORS` in [`packages/shared/src/constants/brand.ts`](../packages/shared/src/constants/brand.ts).
2. Add the new ID to the `z.enum([...])` lists in [`packages/shared/src/schemas/index.ts`](../packages/shared/src/schemas/index.ts).
3. Copy updated `packages/shared/src/*` into `apps/web/src/shared/` (and rebuild `@messenger/shared` via `pnpm --filter @messenger/shared build`).
4. Web (`SettingsModal`), Mobile (`SettingsScreen`), Admin (`/settings`), and Website (`ThemeControls`) automatically render the new swatch from `colorOptions` (`THEME_PRIMARY_COLORS`) with no component layout changes needed.

---

## 8. Automated Verification

- **Unit & Service Tests**: [`backend/tests/appearance-preferences.test.ts`](../backend/tests/appearance-preferences.test.ts) verifies schema validation (`updateAppearanceSchema`), all 6 presets in `getThemePalette()`, and `UsersService.updateAppearance()` persistence.
- **Live End-to-End Audit**: [`backend/tests/modernized-e2e-audit.ts`](../backend/tests/modernized-e2e-audit.ts) tests `PATCH /api/v1/users/me/appearance` + `GET /api/v1/users/me` round-trip persistence against live PostgreSQL.
