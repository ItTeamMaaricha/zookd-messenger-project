# Zookd Messenger — Complete Production Deployment Guide

This guide walks you through deploying every component of **Zookd Messenger** to production:

1. **PostgreSQL 16 Database** (Neon.tech or self-hosted)
2. **Backend API & Socket.IO Server** (`backend/` via `Dockerfile` + `render.yaml` on Render, or Docker Compose / VPS)
3. **Web Messenger Client** (`apps/web/` on Vercel)
4. **Next.js Admin & Operations Panel** (`apps/admin/` on Vercel or Node/Docker)
5. **Mobile App (Android & iOS)** (`apps/mobile/` via Expo EAS Build)
6. **Optional Add-ons** (Cloudflare R2 / S3 storage for encrypted media & subscription payment proofs, LiveKit SFU, Coturn TURN, Redis, Firebase Phone Auth)

> Looking for a **\$0/month free tier setup**? See [`FREE_HOSTING_GUIDE.md`](./FREE_HOSTING_GUIDE.md) and [`docs/architecture/deployment.md`](../architecture/deployment.md).

---

## 1. Architecture Topology

```
                        [ Internet / End Users ]
                                   │
       ┌───────────────────────────┼───────────────────────────┐
       ▼                           ▼                           ▼
[ Web App (Vercel) ]     [ Next.js Admin (Vercel) ]     [ Mobile (EAS / Store) ]
  apps/web (Vite SPA)      apps/admin (Next.js 15)        apps/mobile (Expo)
       │                           │                           │
       └───────────────────────────┼───────────────────────────┘
                                   ▼
                [ Backend API & Socket.IO (Render / Docker) ]
                  Port 4000 — Express, Prisma, Socket.IO, LogBuffer
                                   │
         ┌─────────────────────────┼─────────────────────────┐
         ▼                         ▼                         ▼
[ PostgreSQL 16 (Neon) ]   [ R2 / S3 / Local Disk ]   [ STUN/TURN + LiveKit ]
```

---

## 2. Step 1 — Provision PostgreSQL 16 (Neon.tech)

1. Create a project on [Neon.tech](https://neon.tech) (PostgreSQL 16).
2. Copy the pooled/direct connection string:
   ```text
   postgresql://<user>:<password>@<host>/<db>?sslmode=require
   ```
3. You do **not** need to run migrations manually—the Backend container's startup command automatically runs:
   ```sh
   npx prisma db push --skip-generate && node dist/server.js
   ```
   and `seedDemoAccounts()` idempotently creates the default admin & demo accounts.

---

## 3. Step 2 — Deploy Backend API & Socket.IO (Render)

The root [`Dockerfile`](../../Dockerfile) and [`render.yaml`](../../render.yaml) build `@messenger/shared`, `@messenger/api-client`, and `@messenger/backend` together cleanly.

### Render Settings
- **Repository**: `ItTeamMaaricha/zookd-messenger-project`
- **Branch**: `main`
- **Runtime**: `Docker`
- **Root Directory**: *(leave blank / `.` so `packages/` and `backend/` are both included)*
- **Dockerfile Path**: `./Dockerfile`
- **Docker Build Context**: `.`

### Required Environment Variables (Render Dashboard)
| Variable | Value / Notes |
| :--- | :--- |
| `NODE_ENV` | `production` |
| `PORT` | `4000` |
| `HOST` | `0.0.0.0` |
| `DATABASE_URL` | Your Neon PostgreSQL connection string |
| `JWT_ACCESS_SECRET` | Generate with `openssl rand -hex 32` (min 32 chars) |
| `JWT_REFRESH_SECRET` | Generate with `openssl rand -hex 32` (min 32 chars) |
| `REDIS_ENABLED` | `false` (uses in-memory fallback) or `true` with `REDIS_URL` |
| `ALLOW_DEV_MOCK_OTP` | `false` in production (`true` only for QA/demo environments) |
| `CORS_ORIGINS` | `*` or comma-separated domains (Express & Socket.IO also auto-allow `*.vercel.app`) |
| `STUN_SERVERS` | `stun:stun.l.google.com:19302,stun:stun1.l.google.com:19302` |
| `FIREBASE_PROJECT_ID` | Your Firebase project ID (`zookd-messenger`) |
| `FIREBASE_API_KEY` | Your Firebase Web API key |

### Recommended Production Storage (for Media & Subscription Payment Proofs)
> **Important:** Render's free container filesystem is ephemeral. To persist encrypted chat media and Admin **Subscription Payment Proofs** across restarts/redeploys, configure **Cloudflare R2**, **AWS S3**, or **MinIO**:
- `STORAGE_DRIVER=r2` (or `s3` / `minio`)
- `S3_ENDPOINT=https://<account_id>.r2.cloudflarestorage.com`
- `S3_BUCKET=zookd-messenger-media`
- `S3_ACCESS_KEY_ID=...`
- `S3_SECRET_ACCESS_KEY=...`
- `S3_REGION=auto`

### Verify Backend Health
Once deployed (e.g. `https://zookd-messenger-api.onrender.com`):
- `GET https://<your-api>/health` → `200 { "status": "healthy" }`
- `GET https://<your-api>/api/v1/auth/seed-demo-accounts` → seeds/verifies default admin & demo accounts

---

## 4. Step 3 — Deploy Web Messenger Client (`apps/web` on Vercel)

`apps/web` is self-contained (synced `./src/shared` and `./src/api-client` aliases in `vite.config.ts` and `tsconfig.json`) so Vercel builds it without monorepo workspace errors.

1. Import **`ItTeamMaaricha/zookd-messenger-web`** (or monorepo with Root Directory `apps/web`) in Vercel.
2. **Framework Preset**: `Vite`
3. **Build Command**: `npm run build`
4. **Output Directory**: `dist`
5. **Environment Variables**:
   ```env
   VITE_API_URL=https://<your-backend-domain>/api/v1
   VITE_SOCKET_URL=https://<your-backend-domain>
   ```
6. Deploy and verify `https://<your-web-app>.vercel.app`.

---

## 5. Step 4 — Deploy Next.js Admin Panel (`apps/admin` on Vercel)

`apps/admin` is a standalone **Next.js 15 App Router** app with zero `workspace:*` dependencies, so it deploys directly to Vercel.

1. In Vercel, create a **New Project** pointing to **`ItTeamMaaricha/zookd-messenger-project`**.
2. **Root Directory**: `apps/admin`
3. **Framework Preset**: `Next.js`
4. **Install Command**: `npm install` (or `pnpm install --filter @messenger/admin`)
5. **Build Command**: `npm run build` (`next build`)
6. **Environment Variables**:
   ```env
   NEXT_PUBLIC_API_URL=https://<your-backend-domain>
   NEXT_PUBLIC_SOCKET_URL=https://<your-backend-domain>
   ```
   *(Note: `NEXT_PUBLIC_API_URL` for Admin Panel is the backend root URL **without** `/api/v1`, because `apps/admin/src/lib/api.ts` appends `/api/v1/admin` automatically).*
7. **CRITICAL Security Step After First Login**:
   - Sign in at `https://<your-admin-domain>/login` using the seeded Super Admin (`admin@zookd.app` / `Admin123!`).
   - Open **Admin Team & Roles (`/admins`)**, create your personal `SUPER_ADMIN` account with a strong password, and **disable or delete** the default seeded `Admin123!` accounts (`admin@zookd.app`, `mod@zookd.app`, `support@zookd.app`, `auditor@zookd.app`) in production!

---

## 6. Step 5 — Deploy Mobile App (`apps/mobile` via Expo EAS)

> **Important**: Expo Go does not include native WebRTC calling or the Android CallStyle notification service. Install an EAS Development / Production Build (or a locally prebuilt native build) for Android FCM incoming-call UI and native audio calls.

1. Set `apps/mobile/.env` (or configure EAS `env` in `eas.json`):
   ```env
   EXPO_PUBLIC_API_URL=https://<your-backend-domain>/api/v1
   EXPO_PUBLIC_SOCKET_URL=https://<your-backend-domain>
   ```
   Android uses the FCM project in `apps/mobile/google-services.json` and does not require an Expo project ID for push registration. Add a Google Firebase service-account JSON with Firebase Cloud Messaging send access to the backend secret `FCM_SERVICE_ACCOUNT_JSON` (for example, in Render environment settings); do not put it in the mobile app or commit it. The Android app must be rebuilt after native plugin/config changes. For iOS, configure EAS project ID, APNs credentials, and backend `EXPO_ACCESS_TOKEN` for Expo push delivery. Permission prompts alone do not provide remote push credentials.
2. On Android 13+, grant notification permission. On Android 14+, enable Zookd Messenger full-screen notifications in system settings if you want the lock-screen incoming-call screen; CallStyle alert actions remain available when Android restricts full-screen launch. A force-stopped app cannot receive pushes until manually reopened.
3. Build & submit with EAS CLI:
   ```bash
   cd apps/mobile
   npx eas-cli login
   npx eas-cli project:init

   # Android Play Store AAB or APK
   npx eas-cli build --platform android --profile production

   # iOS App Store IPA (requires Apple Developer Account)
   npx eas-cli build --platform ios --profile production
   ```

---

## 7. Step 6 — Self-Hosted Docker Compose Alternative (All-in-One VPS)

If deploying on a single Ubuntu/Debian VPS (DigitalOcean, Hetzner, AWS EC2) with PostgreSQL, Redis, MinIO, Coturn TURN, and LiveKit SFU:

```bash
# 1. Configure production environment
cp .env.example .env.production
# Edit .env.production with strong JWT secrets, public IP/domain, and TURN/LiveKit keys

# 2. Launch full stack
docker compose -f infrastructure/docker/docker-compose.prod.yml --env-file .env.production up -d --build
```

For **Admin Panel** on the same VPS:
```bash
pnpm --filter @messenger/admin build
NEXT_PUBLIC_API_URL=https://api.yourdomain.com NEXT_PUBLIC_SOCKET_URL=https://api.yourdomain.com pnpm --filter @messenger/admin start
```
Put Nginx or Caddy in front with TLS (`443` -> `4000` for API/Socket.IO, `3001` for Admin, `5173`/static `dist` for Web).

---

## 8. Post-Deployment Verification Checklist

- [ ] `GET /health` returns `200 healthy`.
- [ ] `GET /metrics` & `GET /api-docs` respond as expected.
- [ ] Web (`VITE_API_URL`) connects and registers E2EE devices cleanly.
- [ ] Admin Panel (`/login`) signs in, `/logs` shows `Live Stream` connected, and `/subscriptions` loads `New`, `Requested`, `Active`, `Expired`, and `Disabled` tabs.
- [ ] **Subscription Gate Check**: Register a new test user → verify they see the **Request Subscription** screen and cannot open chats → click **Request Subscription** → activate in Admin (`/subscriptions`) with 1 Month / 1 Year / Custom Date + payment proof → verify user unlocks immediately → disable in Admin → verify user locks immediately.
- [ ] **Firebase SMS Region Policy**: In Firebase Console → Authentication → Settings → SMS Region Policy, enable your target countries.
- [ ] **Default Admin Passwords Rotated**: All seeded `Admin123!` accounts changed or disabled in production.
