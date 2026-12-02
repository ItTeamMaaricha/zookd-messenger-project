# Zookd Messenger — Web Client (`zookd-messenger-web`)

Responsive 3-column desktop and mobile web client for **Zookd Messenger**, built with **React 18**, **Vite**, **TailwindCSS**, **Lucide Icons**, **Socket.IO**, **WebRTC**, and **Google Firebase Phone Auth**.

---

## Key Architecture Notes

- **Self-Contained for Vercel Deployment**:
  - `src/shared/` and `src/api-client/` hold standalone synced copies of `@messenger/shared` and `@messenger/api-client` (resolved via `vite.config.ts` and `tsconfig.json` aliases).
  - This allows deploying `ItTeamMaaricha/zookd-messenger-web` directly on Vercel without monorepo `workspace:*` resolution errors.
  - When updating shared contracts in the monorepo, always keep `src/shared/` and `src/api-client/` synchronized.
- **Centralized Branding**: Edit `src/components/brand/BrandLogo.tsx` or `src/shared/constants/brand.ts` (`BRAND_CONFIG`) to customize the app name, icon SVG, tagline, or theme colors.

---

## Environment Configuration

Switch between local backend and the live Render backend from the monorepo root:

```bash
# Connect to Hosted Render Backend (https://zookd-messenger-project.onrender.com)
pnpm use:hosted

# Connect to Local Backend (http://localhost:4000)
pnpm use:local
```

Or configure `.env` manually:

```env
VITE_API_URL=http://localhost:4000/api/v1
VITE_SOCKET_URL=http://localhost:4000
```

Optional Firebase overrides (defaults already point to the configured `zookd-messenger` Firebase project in `src/lib/firebase.ts`):

```env
VITE_FIREBASE_API_KEY=...
VITE_FIREBASE_AUTH_DOMAIN=...
VITE_FIREBASE_PROJECT_ID=...
```

---

## Local Development & Build

```bash
# Development server (Port 5173)
npm run dev
# Or from monorepo root: pnpm dev:web

# Production build
npm run build
```
