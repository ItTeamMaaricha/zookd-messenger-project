# Zookd Messenger — Web Client (`zookd-messenger-web`)

Responsive 3-column desktop and mobile web client for **Zookd Messenger**, built with **React 18**, **Vite**, **TailwindCSS**, **Lucide Icons**, **Socket.IO**, **WebRTC**, **LiveKit Client**, **@noble/\* E2EE (`WebE2eeManager`)**, and **Google Firebase Phone Auth**.

---


## Key Architecture Notes

- **Self-Contained for Vercel Deployment**:
  - `src/shared/` and `src/api-client/` hold standalone synced copies of `@messenger/shared` and `@messenger/api-client` (resolved via `vite.config.ts` and `tsconfig.json` aliases).
  - This allows deploying `ItTeamMaaricha/zookd-messenger-web` directly on Vercel without monorepo `workspace:*` resolution errors.
  - When updating shared contracts or E2EE primitives in the monorepo, always keep `src/shared/` and `src/api-client/` synchronized.
- **Client-Side E2EE & Encrypted Media**:
  - `src/lib/e2eeClient.ts` (`WebE2eeManager`) manages X25519/Ed25519 device key registration, OTPK replenishment, X3DH + Double Ratchet 1-on-1 sessions, Group Sender Keys, 60-digit Safety Numbers, and AES-256-GCM media/voice note encryption (`<= 50 MB`).
- **1-on-1 P2P & LiveKit Group Calling**:
  - `src/context/SocketContext.tsx` & `src/components/AudioCallModal.tsx` handle 1-on-1 P2P WebRTC calls (`getStats()`, `setSinkId`) as well as LiveKit SFU group calls (`ExternalE2EEKeyProvider`) and live `Add Participant` escalation (`P2P -> SFU_GROUP`).
- **Centralized Branding**: Edit `src/components/brand/BrandLogo.tsx` or `src/shared/constants/brand.ts` (`BRAND_CONFIG`) to customize the app name, icon SVG, tagline, or theme colors.

---

## Environment Configuration

Switch between local backend and the live Render backend from the monorepo root:

```bash
# Arch Linux / macOS
pnpm use:hosted   # Connected -> https://zookd-messenger-project.onrender.com
pnpm use:local    # Connected -> http://localhost:4000

# Windows 10
pnpm use:hosted:win
pnpm use:local:win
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
