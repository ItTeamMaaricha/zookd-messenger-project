# Zookd Messenger — Production Deployment & Operations Guide

This guide provides end-to-end instructions for deploying **Zookd Messenger** to production environments (Render, Neon, Vercel, Railway, DigitalOcean/VPS, or Docker Compose).

> Looking for a **\$0/month free tier setup**? See [`FREE_HOSTING_GUIDE.md`](./FREE_HOSTING_GUIDE.md) and [`docs/architecture/deployment.md`](../architecture/deployment.md).

---

## 1. Production Architecture Overview

```
                      [ Internet / End Users ]
                                 │
             ┌───────────────────┴───────────────────┐
             │ HTTPS / WSS Reverse Proxy (Render/Nginx/Cloudflare)
             ▼                                       ▼
     [ Web App (Vercel/Nginx) ]             [ Backend API (Node.js) ]
     Static SPA + WebE2eeManager            Port 4000 (Express, Socket.IO, BullMQ)
                                                     │
                   ┌─────────────────┬───────────────┴───────────────┐
                   ▼                 ▼                               ▼
          [ PostgreSQL 16 ]     [ Redis 7 / Memory ]       [ STUN/Coturn + LiveKit SFU ]
          Neon / Managed PG     Pub/Sub, Adapter, Queues   P2P TURN + Group SFU Audio
```

---

## 2. Docker Deployment Options

The repository provides two Docker build setups:
- **Monorepo Root `Dockerfile`** + **`render.yaml`** (Recommended for PaaS platforms like Render; builds `@messenger/shared`, `@messenger/api-client`, and `@messenger/backend` together with pnpm 12 `allowBuilds`, installs OpenSSL/libc6-compat for Prisma, runs `npx prisma db push --skip-generate`, and boots `node dist/server.js`).
- **Compose Stack** (`infrastructure/docker/docker-compose.yml` & `docker-compose.prod.yml`): Includes PostgreSQL 16, Redis 7, MinIO object storage, Coturn TURN, and **LiveKit SFU** (`infrastructure/livekit/livekit.yaml`).

### Starting the Self-Hosted Production Compose Stack

```bash
# 1. Copy and configure production secrets
cp .env.example .env.production

# 2. Start all services (PostgreSQL, Redis, MinIO, Backend, Web, Coturn, LiveKit)
docker compose -f infrastructure/docker/docker-compose.prod.yml --env-file .env.production up -d --build
```

---

## 3. Production Readiness Checklist

### Security & Authentication

- [ ] **`NODE_ENV=production`**: Enforces production error handling and non-pretty redacted Pino logging (`METRICS` + structured logs).
- [ ] **`ALLOW_DEV_MOCK_OTP=false`**: Disables static `123456` OTP bypass, disables `devOtp` response disclosure, and enforces strict password matching. *(Keep `true` only on dedicated QA/demo instances).*
- [ ] **JWT Secrets**: Generate strong 64-character hex strings:
  ```bash
  openssl rand -hex 32 # JWT_ACCESS_SECRET
  openssl rand -hex 32 # JWT_REFRESH_SECRET
  ```
- [ ] **CORS Origins**: Express and Socket.IO automatically accept configured `CORS_ORIGINS`, `localhost`, `127.0.0.1`, and `*.vercel.app` origins. Restrict further in `CORS_ORIGINS` for custom domains.
- [ ] **Firebase SMS Region Policy**: In Firebase Console -> Authentication -> Settings -> SMS Region Policy, enable target countries.

### Database & Object Storage

- [ ] **PostgreSQL Backups**: Enable automated daily snapshots on your PostgreSQL provider (Neon, Supabase, AWS RDS).
- [ ] **Schema Sync**: Container CMD automatically executes `npx prisma db push --skip-generate` before starting the server, and `seedDemoAccounts()` runs safely/idempotently.
- [ ] **Encrypted Object Storage (`<= 50 MB`)**: For horizontal persistence of AES-256-GCM encrypted media/voice attachments, set `STORAGE_DRIVER=s3` (or `r2` / `minio`) with bucket + presign env vars (`S3_ENDPOINT`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`) instead of ephemeral container `local` storage.

### Real-Time, Group Calling (LiveKit) & Queues

- [ ] **STUN / Coturn TURN Server**: Configure `STUN_SERVERS` and `TURN_SERVER_URL`, `TURN_SERVER_USERNAME`, `TURN_SERVER_CREDENTIAL` for strict mobile symmetric NAT traversal.
- [ ] **LiveKit SFU (Group Calls & P2P->SFU Escalation)**: Configure `LIVEKIT_URL`, `LIVEKIT_API_KEY`, and `LIVEKIT_API_SECRET` matching `infrastructure/livekit/livekit.yaml` (or LiveKit Cloud).
- [ ] **Redis Mode**: Set `REDIS_ENABLED=false` for single-instance hosting (clean in-memory fallbacks across `redis.service.ts`, `queue.service.ts`, and Socket.IO), or `REDIS_ENABLED=true` + `REDIS_URL` to enable `@socket.io/redis-adapter` and `bullmq` queues across multiple nodes.

---

## 4. Mobile Native App Store Builds (Android & iOS)

> **Important**: While Expo Go supports text messaging & `MobileE2eeManager` testing, native mobile WebRTC (`react-native-webrtc`), CallKit/PushKit, and Android ConnectionService require an **EAS Development Build** or native store build.

```bash
cd apps/mobile
npx eas-cli login
npx eas-cli project:init

# Android Google Play AAB (production) or APK (preview/dev build)
npx eas-cli build --platform android --profile production

# iOS App Store IPA (requires Apple Developer Account)
npx eas-cli build --platform ios --profile production
```

---

## 5. Health Monitoring, Metrics, Logging & Maintenance

- **Health Check Endpoint**: `GET /health` returns `200 OK` with `{ status: "healthy", timestamp }`.
- **Prometheus Metrics**: `GET /metrics` exposes HTTP request histograms, active Socket.IO connections, active rooms, E2EE message counters, and default Node.js process metrics (`prom-client`).
- **Interactive API Docs**: Swagger UI at `GET /api-docs`.
- **Structured & Console Logging**:
  - `requestLogger` (`backend/src/middleware/logger.middleware.ts`) outputs color-coded HTTP latency/status and feeds Prometheus HTTP histograms + redacted `pino` structured logs (`metrics.service.ts`).
  - `SocketServer` (`backend/src/sockets/socket.server.ts`) logs WebSocket auth, `device:`/`user:` rooms, E2EE messaging, reactions/pin/star, key rotation, and P2P WebRTC / LiveKit SFU signaling.
- **Graceful Shutdown**: Handles `SIGINT` and `SIGTERM`, draining HTTP/Socket.IO connections, closing BullMQ workers/queues (`queueService.close()`), Redis, and Prisma cleanly.
- **Remote Demo Account Seed**: Trigger `GET` or `POST /api/v1/auth/seed-demo-accounts` to verify or re-seed test accounts.

---

## 6. Standalone Web & Monorepo Client Connection

For **Web (`apps/web` / `ItTeamMaaricha/zookd-messenger-web`)**:
- Set `VITE_API_URL=https://zookd-messenger-project.onrender.com/api/v1` and `VITE_SOCKET_URL=https://zookd-messenger-project.onrender.com` in Vercel environment variables (or switch locally via `pnpm use:hosted` / `pnpm use:local`).
- Because `apps/web` uses self-contained `./src/shared` and `./src/api-client` aliases, Vercel builds directly without monorepo workspace errors.

For **Mobile (`apps/mobile` / `ItTeamMaaricha/zookd-messenger-mobile`)**:
- Set `EXPO_PUBLIC_API_URL` and `EXPO_PUBLIC_SOCKET_URL` in `apps/mobile/.env`.
