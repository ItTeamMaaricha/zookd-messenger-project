# Zookd Messenger — 100% Free Production Hosting Guide

This guide walks through deploying **Zookd Messenger** (Backend API, PostgreSQL Database, Real-Time WebSockets, and Web App) **completely free of cost ($0/month)** without requiring a credit card.

---

## 🏗️ The 100% Free Architecture Stack

| Layer | Provider | Free Tier Allocation | Cost |
| :--- | :--- | :--- | :--- |
| **PostgreSQL Database** | [Neon.tech](https://neon.tech) | 0.5 GiB storage, Serverless Postgres 16, SSL | **$0** (No credit card) |
| **Backend API & WebSockets** | [Render.com](https://render.com) | 750 free hours/month, Docker support, WSS/HTTPS | **$0** (No credit card) |
| **Web Frontend SPA** | [Vercel](https://vercel.com) or [Cloudflare Pages](https://pages.cloudflare.com) | Unlimited traffic, Global Edge CDN, Free SSL | **$0** |
| **SMS / Phone Auth OTP** | [Firebase Auth](https://firebase.google.com) | 10,000 phone verifications / month (Spark plan) | **$0** |
| **WebRTC Voice Relays** | Google Public STUN | Global STUN servers (`stun.l.google.com:19302`) | **$0** |
| **Cache & Real-Time Sync** | Built-in In-Memory Engine | Supported via `REDIS_ENABLED=false` fallback | **$0** |

---

## Step 1: Create Free PostgreSQL Database on Neon.tech (2 Minutes)

1. Go to **[https://neon.tech](https://neon.tech)** and sign up with your GitHub account.
2. Click **Create Project**:
   - **Name**: `zookd-messenger`
   - **Postgres version**: `16`
   - **Region**: Choose the region closest to you (e.g., `AWS US East (N. Virginia)` or `AWS Asia Pacific (Singapore)`).
3. Once created, copy the **Connection string** (select **Pooled connection**):
   ```text
   postgresql://[user]:[password]@[endpoint]-pooler.[region].aws.neon.tech/neondb?sslmode=require
   ```
   *(Keep this connection string ready for Step 2).*

---

## Step 2: Deploy Backend & WebSockets on Render.com (3 Minutes)

1. Go to **[https://render.com](https://render.com)** and sign in with your GitHub account.
2. Click **New +** $\rightarrow$ **Web Service**.
3. Select **Build and deploy from a Git repository** $\rightarrow$ Next.
4. Connect and choose your repository: **`ItTeamMaaricha/zookd-messenger-project`**.
5. Configure the service settings:
   - **Name**: `zookd-messenger-api`
   - **Region**: Match the region you chose for Neon (e.g. `US East (Ohio)`).
   - **Branch**: `main`
   - **Root Directory**: **LEAVE EMPTY / BLANK** (Do NOT type `backend` here! In a monorepo, Docker must build from the repo root so shared packages are included).
   - **Runtime**: **Docker**
   - **Dockerfile Path**: `Dockerfile` (or `./Dockerfile`)
   - **Docker Build Context Directory**: `.` (or empty)
   - **Instance Type**: **Free** ($0/month)
6. Scroll down to **Environment Variables** and add the following keys:

| Key | Value | Description |
| :--- | :--- | :--- |
| `NODE_ENV` | `production` | Enables production error handling |
| `PORT` | `4000` | Internal port |
| `HOST` | `0.0.0.0` | Container bind address |
| `DATABASE_URL` | *(Paste connection string from Neon)* | Free Postgres connection string |
| `REDIS_ENABLED` | `false` | Enables built-in zero-cost in-memory cache |
| `ALLOW_DEV_MOCK_OTP` | `false` | Enforces real authentication |
| `JWT_ACCESS_SECRET` | *(Random 32+ character string)* | e.g. `zookd_access_secret_production_key_2026_super_safe` |
| `JWT_REFRESH_SECRET` | *(Random 32+ character string)* | e.g. `zookd_refresh_secret_production_key_2026_super_safe` |
| `CORS_ORIGINS` | `*` *(or your Vercel URL)* | Allowed frontend origins |
| `STUN_SERVERS` | `stun:stun.l.google.com:19302,stun:stun1.l.google.com:19302` | Free Google STUN for voice calls |

7. Click **Create Web Service**.
8. Render will pull your repository, build the Docker image, run `prisma db push` automatically to create all tables in Neon, and start the Socket.IO & Express server.
9. Render gives you your free live HTTPS URL (e.g., `https://zookd-messenger-api.onrender.com`).

---

## Step 3: Deploy Web App on Vercel (1 Minute)

1. Go to **[https://vercel.com](https://vercel.com)** and sign in with GitHub.
2. Click **Add New...** $\rightarrow$ **Project**.
3. Import the repository: **`ItTeamMaaricha/zookd-messenger-web`**.
4. Configure Project:
   - **Framework Preset**: `Vite`
   - **Root Directory**: `./`
5. Expand **Environment Variables** and add:
   ```env
   VITE_API_URL=https://zookd-messenger-api.onrender.com/api/v1
   VITE_SOCKET_URL=https://zookd-messenger-api.onrender.com
   ```
   *(Replace with your actual Render URL from Step 2).*
6. Click **Deploy**.
7. In ~30 seconds, your web app is live on a global CDN (e.g. `https://zookd-messenger-web.vercel.app`).

---

## Step 4: Configure Mobile App (React Native / Expo)

Inside `apps/mobile`:
1. In `apps/mobile/.env`, set:
   ```env
   EXPO_PUBLIC_API_URL=https://zookd-messenger-api.onrender.com/api/v1
   EXPO_PUBLIC_SOCKET_URL=https://zookd-messenger-api.onrender.com
   ```
2. Build your free standalone Android APK using EAS free tier:
   ```bash
   cd apps/mobile
   npx eas-cli build --platform android --profile preview
   ```

---

## 💡 Keeping the Free Render Backend Awake (Optional)

Render's free tier spins down after 15 minutes of inactivity and wakes up when a new request arrives (~30s cold start). To keep your free backend awake 24/7:
- Set up a free monitor at **[cron-job.org](https://cron-job.org)** or **[uptimerobot.com](https://uptimerobot.com)**.
- Have it ping `https://zookd-messenger-api.onrender.com/health` every 10 minutes.
