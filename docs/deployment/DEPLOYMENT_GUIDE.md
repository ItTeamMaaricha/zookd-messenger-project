# Zookd Messenger — Production Deployment & Operations Guide

This guide provides end-to-end instructions for deploying **Zookd Messenger** to production environments (Render, Neon, Vercel, Railway, DigitalOcean/VPS, or Docker Compose).

> Looking for a **\$0/month free tier setup**? See [`FREE_HOSTING_GUIDE.md`](./FREE_HOSTING_GUIDE.md).

---

## 1. Production Architecture Overview

```
                      [ Internet / End Users ]
                                 │
             ┌───────────────────┴───────────────────┐
             │ HTTPS / WSS Reverse Proxy (Render/Nginx/Cloudflare)
             ▼                                       ▼
     [ Web App (Vercel/Nginx) ]             [ Backend API (Node.js) ]
     Static SPA / HTML5                     Port 4000 (Express & Socket.IO)
                                                     │
                   ┌─────────────────┬───────────────┴───────────────┐
                   ▼                 ▼                               ▼
          [ PostgreSQL 16 ]     [ Redis 7 / Memory ]         [ STUN / Coturn TURN ]
          Neon / Managed PG     Pub/Sub & Cache              WebRTC Audio Relays
```

---

## 2. Docker Deployment Options

The repository provides two Docker build setups:
- **Monorepo Root `Dockerfile`** + **`render.yaml`** (Recommended for PaaS platforms like Render; builds `@messenger/shared`, `@messenger/api-client`, and `@messenger/backend` together with pnpm 12 `allowBuilds`, installs OpenSSL/libc6-compat for Prisma, runs `npx prisma db push --skip-generate`, and boots `node dist/server.js`).
- **Compose Stack** (`backend/Dockerfile`, `apps/web/Dockerfile`, `infrastructure/docker/docker-compose.prod.yml`): Full multi-container self-hosted stack including PostgreSQL, Redis, and Coturn TURN.

### Starting the Self-Hosted Production Compose Stack

```bash
# 1. Copy and configure production secrets
cp .env.example .env.production

# 2. Start all services (PostgreSQL, Redis, Backend, Web, Coturn)
docker compose -f infrastructure/docker/docker-compose.prod.yml --env-file .env.production up -d --build
```

---

## 3. Production Readiness Checklist

### Security & Authentication

- [ ] **`NODE_ENV=production`**: Enforces production error handling.
- [ ] **`ALLOW_DEV_MOCK_OTP=false`**: Disables static `123456` OTP bypass, disables `devOtp` response disclosure, and enforces strict password matching. *(Keep `true` only on dedicated QA/demo instances).*
- [ ] **JWT Secrets**: Generate strong 64-character hex strings:
  ```bash
  openssl rand -hex 32 # JWT_ACCESS_SECRET
  openssl rand -hex 32 # JWT_REFRESH_SECRET
  ```
- [ ] **CORS Origins**: Express and Socket.IO automatically accept configured `CORS_ORIGINS`, `localhost`, `127.0.0.1`, and `*.vercel.app` origins. Restrict further in `CORS_ORIGINS` for custom domains.
- [ ] **Firebase SMS Region Policy**: In Firebase Console $\rightarrow$ Authentication $\rightarrow$ Settings $\rightarrow$ SMS Region Policy, enable target countries.

### Database & Storage

- [ ] **PostgreSQL Backups**: Enable automated daily snapshots on your PostgreSQL provider (Neon, Supabase, AWS RDS).
- [ ] **Schema Sync**: Container CMD automatically executes `npx prisma db push --skip-generate` before starting the server, and `seedDemoAccounts()` runs safely/idempotently.
- [ ] **Object Storage**: For persistent horizontal media uploads, set `STORAGE_DRIVER=s3` (or `r2` / `minio`) with valid bucket credentials instead of ephemeral container `local` storage.

### Real-Time & WebRTC Voice Calling

- [ ] **STUN / Coturn TURN Server**: Configure `STUN_SERVERS` (default Google STUN) and optionally `TURN_SERVER_URL`, `TURN_SERVER_USERNAME`, `TURN_SERVER_CREDENTIAL` for strict mobile symmetric NAT traversal.
- [ ] **Redis Mode**: Set `REDIS_ENABLED=false` for single-instance hosting (uses built-in in-memory store cleanly) or `REDIS_ENABLED=true` with `REDIS_URL` for multi-instance scaling.

---

## 4. Mobile Native App Store Builds (Android & iOS)

```bash
cd apps/mobile
npx eas-cli login
npx eas-cli project:init

# Android Google Play AAB (production) or APK (preview)
npx eas-cli build --platform android --profile production

# iOS App Store IPA (requires Apple Developer Account)
npx eas-cli build --platform ios --profile production
```

---

## 5. Health Monitoring, Logging & Maintenance

- **Health Check Endpoint**: `GET /health` returns `200 OK` with `{ status: "healthy", timestamp }`.
- **Interactive API Docs**: Swagger UI at `GET /api-docs`.
- **Rich Console Logging**:
  - `requestLogger` (`backend/src/middleware/logger.middleware.ts`) outputs color-coded HTTP method, path, status, latency, user/phone tag, and server error message.
  - `SocketServer` (`backend/src/sockets/socket.server.ts`) logs WebSocket auth, rooms, messaging, typing, and WebRTC signaling.
- **Graceful Shutdown**: Handles `SIGINT` and `SIGTERM`, draining HTTP/Socket.IO connections and disconnecting Prisma cleanly.
- **Remote Demo Account Seed**: Trigger `GET` or `POST /api/v1/auth/seed-demo-accounts` to verify or re-seed test accounts.

---

## 6. Standalone Web & Monorepo Client Connection

For **Web (`apps/web` / `ItTeamMaaricha/zookd-messenger-web`)**:
- Set `VITE_API_URL=https://zookd-messenger-project.onrender.com/api/v1` and `VITE_SOCKET_URL=https://zookd-messenger-project.onrender.com` in Vercel environment variables (or switch locally via `pnpm use:hosted` / `pnpm use:local`).
- Because `apps/web` uses self-contained `./src/shared` and `./src/api-client` aliases, Vercel builds directly without monorepo workspace errors.

For **Mobile (`apps/mobile` / `ItTeamMaaricha/zookd-messenger-mobile`)**:
- Set `EXPO_PUBLIC_API_URL` and `EXPO_PUBLIC_SOCKET_URL` in `apps/mobile/.env`.
