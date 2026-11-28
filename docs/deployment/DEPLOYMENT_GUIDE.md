# Zookd Messenger — Production Deployment & Operations Guide

This guide provides end-to-end instructions for deploying **Zookd Messenger** to production environments (AWS, Railway, DigitalOcean, VPS, Render, or Kubernetes).

---

## 1. Production Architecture Overview

```
                      [ Internet / End Users ]
                                 │
             ┌───────────────────┴───────────────────┐
             │ HTTPS / WSS Reverse Proxy (Nginx/Cloudflare)
             ▼                                       ▼
     [ Web App (Nginx) ]                   [ Backend API (Node.js) ]
     Static SPA / HTML5                   Port 4000 (Express & Socket.IO)
                                                     │
                   ┌─────────────────┬───────────────┴───────────────┐
                   ▼                 ▼                               ▼
          [ PostgreSQL 16 ]     [ Redis 7 ]                  [ Coturn TURN/STUN ]
          Managed Database     Pub/Sub & Cache             WebRTC Audio Relays
```

---

## 2. Production Docker Deployment (One-Command Setup)

The repository provides production-hardened multi-stage Dockerfiles:

- `backend/Dockerfile` (Node.js 20 Alpine, multi-stage pnpm build)
- `apps/web/Dockerfile` (Node.js 20 Alpine build $\rightarrow$ Nginx Alpine static server)
- `infrastructure/docker/docker-compose.prod.yml`

### Starting the Production Stack

```bash
# 1. Copy and configure production secrets
cp .env.example .env.production

# 2. Start all services (PostgreSQL, Redis, Backend, Web, Coturn)
docker compose -f infrastructure/docker/docker-compose.prod.yml --env-file .env.production up -d --build
```

---

## 3. Production Readiness Checklist

Before taking the application live for paying customers:

### Security & Authentication

- [ ] **`NODE_ENV=production`**: Enforces strict error logging and disables development stack traces.
- [ ] **`ALLOW_DEV_MOCK_OTP=false`**: Disables static `123456` and prevents mock OTP bypass.
- [ ] **JWT Secrets**: Generate strong cryptographic 64-character hex strings:
  ```bash
  openssl rand -hex 32 # for JWT_ACCESS_SECRET
  openssl rand -hex 32 # for JWT_REFRESH_SECRET
  ```
- [ ] **CORS Origins**: Configure `CORS_ORIGINS` to match your registered domains (e.g. `https://zookd.com,https://app.zookd.com`).
- [ ] **Firebase SMS Region Policy**: In Firebase Console $\rightarrow$ Authentication $\rightarrow$ Settings $\rightarrow$ SMS Region Policy, enable target countries.

### Database & Storage

- [ ] **PostgreSQL Backups**: Enable automated daily snapshots and point-in-time recovery on your managed PostgreSQL provider (Supabase, Neon, AWS RDS).
- [ ] **Prisma Migrations**: Execute `npx prisma migrate deploy` in your production build pipeline.
- [ ] **Object Storage**: For high-volume production media attachments, set `STORAGE_DRIVER=s3` (or `r2` / `minio`) with valid S3 access keys.

### Real-Time & WebRTC Voice Calling

- [ ] **Coturn TURN Server**: Ensure public IP address and credentials are set in `TURN_SERVER_URL`, `TURN_SERVER_USERNAME`, and `TURN_SERVER_CREDENTIAL` so voice calls can traverse strict carrier firewalls and mobile 4G/5G symmetric NATs.
- [ ] **Redis Pub/Sub**: Set `REDIS_ENABLED=true` when running multiple backend instances behind a load balancer.

---

## 4. Mobile Native App Store Builds (Android & iOS)

### 1. Android Production APK / Google Play App Bundle (AAB)

```bash
cd apps/mobile

# Configure EAS credentials
npx eas-cli login
npx eas-cli project:init

# Build Android App Bundle (AAB) for Google Play Store:
npx eas-cli build --platform android --profile production
```

### 2. iOS Production App Store Build

_(Requires Apple Developer Account)_

```bash
cd apps/mobile

# Build iOS IPA for App Store submission:
npx eas-cli build --platform ios --profile production
```

---

## 5. Health Monitoring & Maintenance

- **Health Check Endpoint**: `GET /health` returns `200 OK` with timestamp.
- **API Documentation**: Interactive Swagger available at `GET /api-docs`.
- **Graceful Shutdown**: Node.js catches `SIGINT` and `SIGTERM`, drains active WebSocket connections, and closes PostgreSQL connections cleanly without data loss.
  ▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄
  █ ▄▄▄▄▄ █ ██▀▀▀▀▄▀█ ▄▄▄▄▄ █
  █ █ █ █ ▀█ ▀█ ▄█ █ █ █
  █ █▄▄▄█ █▀ █▄ ▀▄██ █▄▄▄█ █
  █▄▄▄▄▄▄▄█▄█ ▀▄█ █▄█▄▄▄▄▄▄▄█
  █▄ ▀▀ ▄▄███▄█▄█▄ █▀█ ▀▄▄ ▄█
  ██ ▀▄▄ ▄ ▄ ▄█▀▄█▄▀▄▄▀ ▀██
  █▀ █ █▄▄▄▀█▀▄▀█▄▀▄▀▄ ▀▄ ▀██
  ███ █▄█ █▀ ▄██ █▀██ ▀███
  █▄▄▄███▄▄ █▀█▄▀▄ ▄▄▄ ▀ ▄▄█
  █ ▄▄▄▄▄ █▀▄▄█▀██▀ █▄█ ▀▀▀██
  █ █ █ █▄ █▄ █▄▀▄▄ ▄▄▀ ▀▀█
  █ █▄▄▄█ █▀▄█▄███▄▄▄ ▀█▀▀ ██
  █▄▄▄▄▄▄▄█▄▄▄███▄████▄▄▄▄▄▄█

› Metro waiting on exp://10.97.183.181:8082
› Scan the QR code above with Expo Go (Android) or the Camera app (iOS)

› Web is waiting on http://localhost:8082

› Using Expo Go
› Press s │ switch to development build

› Press a │ open Android
› Press w │ open web

› Press j │ open debugger
› Press r │ reload app
› Press m │ toggle menu
› shift+m │ more tools
› Press o │ open project code in your editor

› Press ? │ show all commands

› Opening on Android...
Failed to resolve the Android SDK path. Default install location not found: /home/moon/Android/sdk. Use ANDROID_HOME to set the Android SDK location.
Failed to resolve the Android SDK path. Default install location not found: /home/moon/Android/sdk. Use ANDROID_HOME to set the Android SDK location.
Failed to resolve the Android SDK path. Default install location not found: /home/moon/Android/sdk. Use ANDROID_HOME to set the Android SDK location.
Failed to resolve the Android SDK path. Default install location not found: /home/moon/Android/sdk. Use ANDROID_HOME to set the Android SDK location.
Failed to resolve the Android SDK path. Default install location not found: /home/moon/Android/sdk. Use ANDROID_HOME to set the Android SDK location.
Failed to resolve the Android SDK path. Default install location not found: /home/moon/Android/sdk. Use ANDROID_HOME to set the Android SDK location.
[ADB] Couldn't reverse port 8082: adb: device offline
Failed to resolve the Android SDK path. Default install location not found: /home/moon/Android/sdk. Use ANDROID_HOME to set the Android SDK location.
Failed to resolve the Android SDK path. Default install location not found: /home/moon/Android/sdk. Use ANDROID_HOME to set the Android SDK location.
Failed to resolve the Android SDK path. Default install location not found: /home/moon/Android/sdk. Use ANDROID_HOME to set the Android SDK location.
Failed to resolve the Android SDK path. Default install location not found: /home/moon/Android/sdk. Use ANDROID_HOME to set the Android SDK location.
Failed to resolve the Android SDK path. Default install location not found: /home/moon/Android/sdk. Use ANDROID_HOME to set the Android SDK location.
Failed to resolve the Android SDK path. Default install location not found: /home/moon/Android/sdk. Use ANDROID_HOME to set the Android SDK location.
Failed to resolve the Android SDK path. Default install location not found: /home/moon/Android/sdk. Use ANDROID_HOME to set the Android SDK location.
Failed to resolve the Android SDK path. Default install location not found: /home/moon/Android/sdk. Use ANDROID_HOME to set the Android SDK location.
› Opening exp://10.97.183.181:8082 on Pixel_8
Failed to resolve the Android SDK path. Default install location not found: /home/moon/Android/sdk. Use ANDROID_HOME to set the Android SDK location.
Failed to resolve the Android SDK path. Default install location not found: /home/moon/Android/sdk. Use ANDROID_HOME to set the Android SDK location.
Error: adb: device offline => fix the adb issue
