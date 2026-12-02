# Zookd Messenger

Production-Ready Cross-Platform Messaging Application (Android, iOS, and Web) with authentic WhatsApp UI, WebRTC Peer-to-Peer Voice Calling, Strict 100-Friend Privacy Engine, Unified Password + Google Firebase Phone Authentication, and Zero-PII Master Account Deletion.

Built with a unified TypeScript monorepo: **React Native (Expo SDK 52)**, **React 18 (Vite)**, **Node.js (Express)**, **PostgreSQL 16 (Prisma ORM)**, **Socket.IO**, and **WebRTC**.

> **For AI Assistants**: Read [`AGENTS.md`](./AGENTS.md) first for all project rules, architectural constraints, multi-repo sync requirements, and owner instructions.

---

## 🌟 Key Features

- 📱 **Unified Phone Identity, Password & Firebase OTP Auth**:
  - E.164 international phone numbers with 200+ country code selector (preserving test numbers like `0000000001`).
  - Returning logins use **Phone Number + Password** (Argon2id hashed) for instant login without SMS waiting.
  - Registration and Self-Service Password Reset verify phone ownership via **Google Firebase Phone Auth** (10,000 free global SMS/month) or custom HTTP / Twilio / dev mock OTP (`devOtp` autofill banner when `ALLOW_DEV_MOCK_OTP=true`).
- 🤝 **Friend-First Messaging Model**: Users **must** become accepted friends before initiating 1-on-1 private conversations or calls.
- 🔒 **Strict 100-Friend Maximum Limit**: Every user account is strictly capped at 100 accepted friends, enforced atomically at the PostgreSQL transaction level for both sender and recipient.
- 💬 **Real-Time Messaging**: Socket.IO transport with live message delivery, typing indicators (`typing:start`/`typing:stop`), online presence, client-generated UUID idempotency, delivery/read receipts, 15-minute edit window, "Delete for Me", "Delete for Everyone" (24h window), and media attachments.
- 👥 **Group Conversations**: Group creation with friends-only member restriction (up to 200 members), role management (Admins/Members), and automatic admin promotion.
- 📁 **Participant-Specific Chat Archiving**: Users can archive chats independently without affecting other participants.
- 📞 **WebRTC Peer-to-Peer Audio Calling**: P2P audio calls with Socket.IO SDP/ICE signaling, Google STUN / Coturn TURN fallback (RFC 5766), active call timers, mute/speaker controls, and chat header call button on Web & Mobile. *(By design, Stories/Status and Video Calling are excluded).*
- 🎨 **Centralized Branding (`BrandLogo`)**: Single master brand config (`packages/shared/src/constants/brand.ts`) powering both Web and Mobile logos, names, taglines, and colors.
- 🗑️ **MASTER PERMANENT ACCOUNT DELETION (Highest Priority)**:
  - Accessible via Settings: **"Permanently Delete My Account"**.
  - Re-authenticates with OTP (`ACCOUNT_DELETION`) and requires exact confirmation phrase: `DELETE MY ACCOUNT PERMANENTLY`.
  - Atomically hard-deletes user record, cascading through profile, sessions, friend relationships, group memberships, call logs, and messages.
  - Deletes physical media files from disk/S3 and purges cache keys.
  - Zero PII retained; anonymous audit record (`AccountDeletionAudit`) stores only execution counters.
  - **Operator cannot recover data.**

---

## 🛠️ Technology Stack

| Layer                 | Technologies                                                  |
| --------------------- | ------------------------------------------------------------- |
| **Mobile App**        | React Native, Expo SDK 52, Expo Router, TypeScript            |
| **Web App**           | React 18, Vite, TailwindCSS, Lucide Icons, Firebase Auth SDK  |
| **Backend**           | Node.js 20, Express.js, Socket.IO, Prisma ORM, Argon2id, Zod  |
| **Database**          | PostgreSQL 16 (Neon.tech in prod / local PG on port `5433` or Docker) |
| **Caching & PubSub**  | Redis 7 (optional; resilient built-in in-memory fallback via `REDIS_ENABLED=false`) |
| **Real-Time & Audio** | Socket.IO, WebRTC (Google STUN / Coturn TURN)                 |
| **Hosting Stack**     | Render (Docker API), Neon.tech (Postgres), Vercel (Web SPA)   |
| **Monorepo Tooling**  | pnpm 12 workspaces, Turborepo, Vitest, tsx                    |

---

## 📁 Monorepo Folder Structure

```
messenger/
├── AGENTS.md                    # Complete project instructions & rules for future AI assistants
├── Dockerfile                   # Root multi-stage Docker build (used by Render deployment)
├── render.yaml                  # Render.com service blueprint
├── apps/
│   ├── web/                     # React 18 / Vite 3-column WhatsApp-style web client (also synced to zookd-messenger-web)
│   │   ├── src/
│   │   │   ├── components/      # AuthScreen, BrandLogo, ChatList, ChatWindow, SidebarRail, FriendsModal, AudioCallModal, SettingsModal
│   │   │   ├── context/         # AuthContext, SocketContext
│   │   │   ├── lib/             # firebase.ts (Phone Auth + invisible reCAPTCHA)
│   │   │   ├── shared/          # Standalone copy of @messenger/shared for Vercel builds
│   │   │   └── api-client/      # Standalone copy of @messenger/api-client for Vercel builds
│   │   ├── .env.hosted          # Hosted Render API target preset
│   │   ├── .env.local-dev       # Local backend target preset
│   │   └── vite.config.ts       # Local dev server & /api, /socket.io proxy
│   └── mobile/                  # React Native / Expo mobile client (also synced to zookd-messenger-mobile)
│       ├── app/                 # (auth)/login.tsx, otp.tsx, (tabs)/index,friends,archived,settings, chat/[id], call/[id], group/new
│       ├── components/          # BrandLogo.tsx
│       ├── lib/                 # firebase.ts
│       ├── metro.config.js      # Monorepo workspace resolution for Metro bundler
│       └── app.json
├── backend/                     # Node.js / Express / Socket.IO API
│   ├── src/
│   │   ├── config/              # Validated env config (env.ts with booleanEnv parser)
│   │   ├── database/            # Prisma client singleton
│   │   ├── middleware/          # Auth, Validation, Rate-Limiting, ANSI Color Request Logger, Error Handler
│   │   ├── modules/
│   │   │   ├── auth/            # Login, Register, Reset Password, Send/Verify OTP, Firebase Verify, Demo Seed endpoint
│   │   │   ├── users/           # User profile, privacy settings & user search
│   │   │   ├── friends/         # 100-friend limit atomic transaction engine
│   │   │   ├── conversations/   # 1-on-1 private chat with friend validation
│   │   │   ├── messages/        # Real-time messages, edits, deletes, receipts
│   │   │   ├── groups/          # Group chat management (friends-only membership)
│   │   │   ├── archive/         # Participant-specific archiving
│   │   │   ├── calls/           # WebRTC call history & signaling endpoints
│   │   │   ├── account-deletion/# MASTER PERMANENT ACCOUNT DELETION ORCHESTRATOR
│   │   │   └── media/           # Media upload & validation
│   │   ├── services/            # seed.service.ts (auto-seed), sms.service.ts, storage.service.ts, redis.service.ts
│   │   ├── sockets/             # Socket.IO server with formatted event logging & WebRTC signaling
│   │   ├── app.ts               # Express app, dynamic CORS (.vercel.app + localhost), Swagger (/api-docs)
│   │   └── server.ts            # HTTP + Socket.IO entrypoint (auto-seeds demo accounts)
│   ├── prisma/
│   │   ├── schema.prisma        # Complete PostgreSQL relational schema
│   │   └── seed.ts              # CLI seed script with 5 test users & friendships
│   └── tests/                   # Vitest unit tests + full-backend-audit.ts integration script
├── packages/
│   ├── shared/                  # Shared Zod schemas, constants (MAX_FRIENDS_LIMIT = 100, BRAND_CONFIG), types
│   └── api-client/              # Universal REST API & Socket.IO client SDK (unwraps server error messages)
├── infrastructure/
│   ├── docker/                  # Docker Compose (PostgreSQL, Redis, MinIO, Coturn, prod compose)
│   ├── coturn/                  # Coturn TURN/STUN configuration (RFC 5766)
│   └── postgres/                # Auto-managed local PostgreSQL data directory (port 5433)
├── scripts/
│   ├── dev.sh                   # One-command full-stack launcher
│   ├── ensure-db.sh             # Auto-starts local PostgreSQL on port 5433
│   └── generate_user_guide_pdf.py # Generates docs/USER_GUIDE.pdf
└── docs/                        # Complete technical documentation & user manual
```

---

## 🚀 Getting Started (Local Development)

### 1. Prerequisites

- **Node.js**: v20+ recommended (v18+ minimum)
- **pnpm**: v12+ (`npm install -g pnpm@12.19.0`)
- **PostgreSQL**: Local `pg_ctl`/`postgres` binaries (auto-started on port `5433` by `scripts/ensure-db.sh` on Linux or `scripts/ensure-db.ps1` on Windows) **or** Docker Compose / Neon.tech

### 2. Quick One-Command Startup

#### Arch Linux / macOS (Bash)
```bash
pnpm install
pnpm dev
```

#### Windows 10 (PowerShell / Command Prompt)
```powershell
pnpm install
pnpm dev:win
```

`pnpm dev` (via `scripts/dev.sh` on Linux) and `pnpm dev:win` (via `scripts/dev.ps1` on Windows 10) automatically:
1. Configure `ANDROID_HOME` for Android Studio emulators if installed (`~/Android/Sdk` on Linux, `%LOCALAPPDATA%\Android\Sdk` on Windows).
2. Copy `.env.example` $\rightarrow$ `.env` $\rightarrow$ `backend/.env` if missing.
3. Start local PostgreSQL on port `5433` via `scripts/ensure-db.sh` / `scripts/ensure-db.ps1` (or fall back to Docker Postgres on `5432` / skip if a remote Neon `DATABASE_URL` is configured).
4. Build `@messenger/shared` and `@messenger/api-client`, generate Prisma client, push schema, and seed demo accounts.
5. Start **Backend (`http://localhost:4000`)**, **Web (`http://localhost:5173`)**, and **Expo Metro (`http://localhost:8081`)** concurrently.

### 3. Running Services Individually

#### Arch Linux / macOS
```bash
# Start Backend API & WebSocket Server (auto-starts local PostgreSQL on 5433)
pnpm dev:backend

# Start Web Application (Port 5173)
pnpm dev:web

# Start Mobile Application (Expo Metro on Port 8081)
pnpm dev:mobile
```

#### Windows 10
```powershell
# Start Backend API & WebSocket Server (auto-starts local PostgreSQL on 5433 or Docker/remote DB)
pnpm dev:backend:win

# Start Web Application (Port 5173)
pnpm dev:web

# Start Mobile Application (Expo Metro on Port 8081)
pnpm dev:mobile
```

### 4. Switching Web App Between Local & Hosted Backends

#### Arch Linux / macOS
```bash
# Point local web app (http://localhost:5173) to the hosted Render backend
pnpm use:hosted

# Point local web app back to your local backend (http://localhost:4000)
pnpm use:local
```

#### Windows 10
```powershell
# Point local web app (http://localhost:5173) to the hosted Render backend
pnpm use:hosted:win

# Point local web app back to your local backend (http://localhost:4000)
pnpm use:local:win
```

---

## 👤 Demo & QA Accounts

All databases (local via `pnpm db:seed` and hosted on startup via `seedDemoAccounts()` or `GET /api/v1/auth/seed-demo-accounts`) are seeded with 5 ready-to-use test accounts:

| User | Country Code | Phone Number | Password (`ALLOW_DEV_MOCK_OTP=true`) |
| :--- | :--- | :--- | :--- |
| **Alice Johnson** | 🇺🇸 `+1` | `0000000001` (`+10000000001`) | `password123` or `Password123!` |
| **Alice (QA Test)** | 🇺🇸 `+1` | `000000001` (`+1000000001`) | `password123` or `Password123!` |
| **Bob Smith** | 🇺🇸 `+1` | `0000000002` (`+10000000002`) | `password123` or `Password123!` |
| **Charlie Davis** | 🇺🇸 `+1` | `0000000003` (`+10000000003`) | `password123` or `Password123!` |
| **Shashank** | 🇮🇳 `+91` | `8004669175` (`+918004669175`) | `password123` or `Password123!` |

> In development (`ALLOW_DEV_MOCK_OTP=true`), OTP requests return `devOtp` on screen with a **Tap to autofill** banner, and `123456` also works as a dev bypass code.

---

## 📱 Running on Native Platforms

### Web Browser
Open [http://localhost:5173](http://localhost:5173).

### Android Emulator / Device (Expo)
On Android emulators, `apps/mobile/app/_layout.tsx` automatically rewrites `localhost` to `10.0.2.2` so local API and Socket.IO traffic reaches your host machine backend cleanly.

```bash
cd apps/mobile
npx expo start --android
# Or native build: npx expo run:android
```

### iOS (Expo)
```bash
cd apps/mobile
npx expo run:ios
# Or scan QR code via Expo Go
```

---

## 🧪 Automated Testing & Audits

```bash
# Run unit tests across workspace (Vitest)
pnpm test

# Run full end-to-end backend integration audit (requires running backend on port 4000)
npx tsx backend/tests/full-backend-audit.ts
```

Verified suites cover:
- Mandatory strict 100-friend limit atomic enforcement (`friend-limit.test.ts`)
- Rejection of messaging between strangers (`messaging-rules.test.ts`)
- Password hashing, validation schemas & Firebase verification (`auth-password.test.ts`)
- SMS service providers & E.164 normalization (`sms-service.test.ts`)
- Real-time Socket.IO broadcasts, typing status & idempotency (`realtime-socket.test.ts`)
- Master Account Deletion cascade & zero-PII audit record (`account-deletion.test.ts`)
- Live HTTP/WebSocket end-to-end audit (`full-backend-audit.ts`)

---

## 📖 In-Depth Documentation

- **[AI Instructions & Project Rules](./AGENTS.md)** — Complete specification & context for future AI assistants
- **[User Guide (Markdown)](./docs/USER_GUIDE.md)** & **[User Guide (PDF)](./docs/USER_GUIDE.pdf)**
- **[Unified Authentication & Firebase Guide](./docs/AUTHENTICATION_AND_FIREBASE.md)**
- **[100% Free Production Hosting Guide](./docs/deployment/FREE_HOSTING_GUIDE.md)**
- **[Production Deployment & Operations Guide](./docs/deployment/DEPLOYMENT_GUIDE.md)**
- **[System Architecture](./docs/architecture/SYSTEM_ARCHITECTURE.md)**
- **[Technology Stack & Rationale](./docs/TECH_STACK.md)**
- **[Database Schema & ERD](./docs/database/DATABASE_SCHEMA.md)**
- **[Phone OTP Flow](./docs/authentication/PHONE_OTP_FLOW.md)**
- **[100-Friend Limit & Relationship Engine](./docs/friend-system/FRIEND_LIMIT_100.md)**
- **[Real-Time Messaging Pipeline](./docs/messaging/REALTIME_MESSAGING.md)**
- **[WebRTC Audio Calling](./docs/audio-calling/WEBRTC_AUDIO_CALLING.md)**
- **[Master Permanent Account Deletion](./docs/account-deletion/MASTER_DELETE_ACCOUNT.md)**
- **[Security & Threat Model](./docs/security/SECURITY_AND_PRIVACY.md)**
- **[Testing Strategy](./docs/testing/TESTING_STRATEGY.md)**
- **[Implementation Status](./docs/IMPLEMENTATION_STATUS.md)**
