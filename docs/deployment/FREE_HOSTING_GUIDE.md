# Zookd Messenger — 100% Free Production Hosting Guide

This guide walks through deploying **Zookd Messenger** (Backend API, PostgreSQL Database, Real-Time WebSockets, and Web App) **completely free of cost (\$0/month)** without requiring a credit card.

---

## 🏗️ The 100% Free Architecture Stack

| Layer | Provider | Free Tier Allocation | Cost |
| :--- | :--- | :--- | :--- |
| **PostgreSQL Database** | [Neon.tech](https://neon.tech) | 0.5 GiB storage, Serverless Postgres 16, SSL | **\$0** (No credit card) |
| **Backend API & WebSockets** | [Render.com](https://render.com) | 750 free hours/month, Docker support, WSS/HTTPS | **\$0** (No credit card) |
| **Web Frontend SPA** | [Vercel](https://vercel.com) or [Cloudflare Pages](https://pages.cloudflare.com) | Unlimited traffic, Global Edge CDN, Free SSL | **\$0** |
| **SMS / Phone Auth OTP** | [Firebase Auth](https://firebase.google.com) | 10,000 phone verifications / month (Spark plan) | **\$0** |
| **WebRTC Voice Relays** | Google Public STUN | Global STUN servers (`stun.l.google.com:19302`) | **\$0** |
| **Cache, Queues & Adapter** | Built-in In-Memory Fallbacks | Enabled cleanly via `REDIS_ENABLED=false` | **\$0** |

> **Scope Note for Dedicated Real-Time Add-Ons**: E2EE (`@noble/*`), password/Firebase auth, 1-on-1 P2P WebRTC calls over Google STUN, and single-instance API/WebSockets run cleanly inside the **$0 free tier**. However, multi-party **LiveKit SFU group calls** (`LIVEKIT_URL`/`API_KEY`/`API_SECRET`), **Coturn TURN** symmetric-NAT relays, persistent horizontal **S3/R2 object storage**, and **multi-instance Redis (`REDIS_ENABLED=true`)** require a LiveKit/Cloudflare R2/TURN/Redis plan or Docker/VPS host (see [`DEPLOYMENT_GUIDE.md`](./DEPLOYMENT_GUIDE.md)).

---

## Step 1: Create Free PostgreSQL Database on Neon.tech (2 Minutes)

1. Go to **[https://neon.tech](https://neon.tech)** and sign up with your GitHub account.
2. Click **Create Project**:
   - **Name**: `zookd-messenger`
   - **Postgres version**: `16`
   - **Region**: Choose the region closest to you (e.g., `AWS US East (Ohio)` or `AWS Asia Pacific (Singapore)`).
3. Once created, copy the **Connection string** (select **Pooled connection**):
   ```text
   postgresql://[user]:[password]@[endpoint]-pooler.[region].aws.neon.tech/neondb?sslmode=require
   ```

---

## Step 2: Deploy Backend & WebSockets on Render.com (3 Minutes)

The repository includes a root [`Dockerfile`](../../Dockerfile) and [`render.yaml`](../../render.yaml) pre-configured for Render Docker deployment.

1. Go to **[https://render.com](https://render.com)** and sign in with your GitHub account.
2. Click **New +** $\rightarrow$ **Web Service** (or **Blueprint** using `render.yaml`).
3. Connect and choose **`ItTeamMaaricha/zookd-messenger-project`**.
4. Configure service settings:
   - **Name**: `zookd-messenger-project` (or `zookd-messenger-api`)
   - **Region**: Match Neon region (e.g. `Ohio`)
   - **Branch**: `main`
   - **Root Directory**: **LEAVE EMPTY / BLANK** *(In a monorepo, Docker must build from the repo root so `packages/shared` and `packages/api-client` are included).*
   - **Runtime**: **Docker**
   - **Dockerfile Path**: `./Dockerfile`
   - **Docker Build Context Directory**: `.`
   - **Instance Type**: **Free** (\$0/month)
5. Add **Environment Variables**:

| Key | Value | Description |
| :--- | :--- | :--- |
| `NODE_ENV` | `production` | Enables production mode |
| `PORT` | `4000` | Internal HTTP/WSS port |
| `HOST` | `0.0.0.0` | Container bind address |
| `DATABASE_URL` | *(Neon connection string)* | Serverless Postgres URL |
| `REDIS_ENABLED` | `false` | Uses built-in in-memory cache without Redis errors |
| `ALLOW_DEV_MOCK_OTP` | `false` *(or `true` for QA testing)* | Controls `devOtp` UI banner & static OTP bypass |
| `JWT_ACCESS_SECRET` | *(32+ char secret)* | JWT access token signing key |
| `JWT_REFRESH_SECRET` | *(32+ char secret)* | JWT refresh token signing key |
| `CORS_ORIGINS` | `*` | Wildcard (Express & Socket.IO also auto-allow `*.vercel.app` and `localhost`) |
| `STUN_SERVERS` | `stun:stun.l.google.com:19302,stun:stun1.l.google.com:19302` | Free Google STUN for WebRTC calls |

6. Deploy! Render runs `npx prisma db push --skip-generate && node dist/server.js`, automatically syncing tables and calling `seedDemoAccounts()` on boot.
7. Current live backend instance: **`https://zookd-messenger-project.onrender.com`**
   - Verify health: `GET https://zookd-messenger-project.onrender.com/health`
   - Verify/refresh demo accounts anytime: `GET https://zookd-messenger-project.onrender.com/api/v1/auth/seed-demo-accounts`

---

## Step 3: Deploy Web App on Vercel (1 Minute)

`apps/web` is maintained in **`ItTeamMaaricha/zookd-messenger-web`** with self-contained copies of `src/shared` and `src/api-client` (zero `workspace:*` references so Vercel builds directly with `npm`/`vite`).

1. Go to **[https://vercel.com](https://vercel.com)** and sign in with GitHub.
2. Click **Add New...** $\rightarrow$ **Project** and import **`ItTeamMaaricha/zookd-messenger-web`**.
3. Configure Project:
   - **Framework Preset**: `Vite`
   - **Root Directory**: `./`
4. Add **Environment Variables**:
   ```env
   VITE_API_URL=https://zookd-messenger-project.onrender.com/api/v1
   VITE_SOCKET_URL=https://zookd-messenger-project.onrender.com
   ```
5. Click **Deploy**. Any `*.vercel.app` domain is automatically trusted by Render CORS.

### Testing Local Web App Against the Hosted Render API
From the monorepo root, switch environments with one command:
```bash
# Arch Linux / macOS:
pnpm use:hosted   # http://localhost:5173 -> Hosted Render API
pnpm use:local    # Switch back -> Local Backend (http://localhost:4000)

# Windows 10:
pnpm use:hosted:win
pnpm use:local:win
```

---

## Step 4: Configure Mobile App (React Native / Expo)

Inside `apps/mobile`:
1. In `apps/mobile/.env`, point to Render when testing against production:
   ```env
   EXPO_PUBLIC_API_URL=https://zookd-messenger-project.onrender.com/api/v1
   EXPO_PUBLIC_SOCKET_URL=https://zookd-messenger-project.onrender.com
   ```
   *(For local development, keep `http://localhost:4000`; Android emulators automatically map `localhost` $\rightarrow$ `10.0.2.2`).*
2. Build your standalone Android APK using EAS free tier:
   ```bash
   cd apps/mobile
   npx eas-cli build --platform android --profile preview
   ```

---

## 💡 Keeping the Free Render Backend Awake (Optional)

Render's free tier spins down after 15 minutes of inactivity and wakes up when a new request arrives (~30s cold start). To keep your free backend warm:
- Set up a free monitor at **[cron-job.org](https://cron-job.org)** or **[uptimerobot.com](https://uptimerobot.com)**.
- Ping `https://zookd-messenger-project.onrender.com/health` every 10 minutes.
