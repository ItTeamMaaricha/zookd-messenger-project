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

---

## 6. Cloud Platform Hosting Options (Step-by-Step)

### Option A: Railway.app (Recommended for Fast Cloud Deployment)
Railway natively supports multi-container Docker, PostgreSQL, Redis, and WebSockets out of the box with zero DevOps:
1. Create an account at [Railway.app](https://railway.app).
2. Click **New Project** $\rightarrow$ **Provision PostgreSQL**.
3. Click **Add Service** $\rightarrow$ **Provision Redis**.
4. Click **Add Service** $\rightarrow$ **GitHub Repo** $\rightarrow$ Select `ItTeamMaaricha/zookd-messenger-project`.
5. Under service settings:
   - **Root Directory**: leave as `/`
   - **Dockerfile Path**: `backend/Dockerfile`
   - **Variables**: Reference `${{Postgres.DATABASE_URL}}` for `DATABASE_URL` and `${{Redis.REDIS_URL}}` for `REDIS_URL`. Set `NODE_ENV=production`, `ALLOW_DEV_MOCK_OTP=false`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`.
6. Click **Generate Domain** (e.g. `zookd-api-production.up.railway.app`). Railway provisions SSL certificates and supports WebSockets automatically.

---

### Option B: DigitalOcean Droplet or Ubuntu VPS ($6 - $12/month)
For maximum control, cost-effectiveness, and built-in WebRTC STUN/TURN:

1. **Provision a VPS**:
   - Ubuntu 22.04 LTS or 24.04 LTS (minimum 2 vCPU, 2GB RAM).
2. **Install Docker & Docker Compose**:
   ```bash
   sudo apt update && sudo apt install -y docker.io docker-compose-plugin git ufw
   sudo systemctl enable --now docker
   ```
3. **Clone the Repository**:
   ```bash
   git clone git@github.com:ItTeamMaaricha/zookd-messenger-project.git /opt/zookd
   cd /opt/zookd
   ```
4. **Configure Production Environment**:
   ```bash
   cp .env.example .env.production
   nano .env.production
   ```
   *Fill in your strong JWT secrets (`openssl rand -hex 32`), database password, and your production domain.*
5. **Start Services with Docker Compose**:
   ```bash
   docker compose -f infrastructure/docker/docker-compose.prod.yml --env-file .env.production up -d --build
   ```
6. **Set up Domain & SSL with Certbot / Nginx**:
   ```bash
   sudo apt install -y nginx certbot python3-certbot-nginx
   sudo certbot --nginx -d api.yourdomain.com -d app.yourdomain.com
   ```
   Configure Nginx reverse proxy to forward traffic:
   - `api.yourdomain.com` $\rightarrow$ `http://localhost:4000` (with `Upgrade` and `Connection` headers for WebSockets)
   - `app.yourdomain.com` $\rightarrow$ `http://localhost:80` (Web SPA)

---

### Option C: Render.com
1. Create a **Web Service** on Render pointing to your GitHub repository.
2. Select **Docker** environment and specify `backend/Dockerfile`.
3. Add a **PostgreSQL** instance in the Render dashboard and link the `DATABASE_URL`.
4. Set environment variables (`NODE_ENV=production`, `PORT=4000`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`).
5. Render assigns an HTTPS/WSS URL (`https://zookd-backend.onrender.com`).

---

## 7. Connecting Frontend & Mobile Apps to the Live Backend

Once your backend is hosted (e.g., at `https://api.yourdomain.com`):

### 1. Web Application (`apps/web`)
Create or edit `apps/web/.env.production`:
```env
VITE_API_URL=https://api.yourdomain.com/api/v1
VITE_SOCKET_URL=https://api.yourdomain.com
```
Rebuild and deploy:
```bash
npm run build
```

### 2. Mobile Application (`apps/mobile`)
Edit `apps/mobile/app.json` or `apps/mobile/.env`:
```env
EXPO_PUBLIC_API_URL=https://api.yourdomain.com/api/v1
EXPO_PUBLIC_SOCKET_URL=https://api.yourdomain.com
```
Generate your production Android/iOS builds:
```bash
npx eas-cli build --platform android --profile production
```
