# Zookd Messenger


Production-Ready Cross-Platform Messaging Application (Android, iOS, and Web) with authentic WhatsApp UI, End-to-End Encryption (X3DH + Double Ratchet + Group Sender Keys), AES-256-GCM encrypted media & voice messages, WebRTC 1-on-1 P2P & LiveKit SFU Group Voice Calling (with live P2P→SFU escalation), Strict 100-Friend Privacy Engine, Unified Password + Google Firebase Phone Authentication, and Zero-PII Master Account Deletion.

Built with a unified TypeScript monorepo: **React Native (Expo SDK 52)**, **React 18 (Vite)**, **Node.js (Express)**, **PostgreSQL 16 (Prisma ORM)**, **Socket.IO**, **WebRTC**, **LiveKit SFU**, and **`@noble/*` Cryptography**.

> **For AI Assistants**: Read [`AGENTS.md`](./AGENTS.md) first for all project rules, architectural constraints, multi-repo sync requirements, and owner instructions.

---


## 🌟 Key Features

- 🔐 **End-to-End Encryption (Server-Blind Messaging & Media)**:
  - **1-on-1 E2EE**: X3DH key agreement + Double Ratchet session encryption with Ed25519/X25519 identity keys, signed pre-keys, and one-time pre-keys (`@noble/curves`, `@noble/hashes`, `@noble/ciphers`).
  - **Group E2EE**: Sender Key symmetric ratchet for group text messages + pairwise key distribution (`GROUP_KEY_ROTATED` on member changes).
  - **Multi-Device Management & Verification**: Device key bundles (`UserDevice`, `OneTimePreKey`), linked-device listing/revocation, and 60-digit Safety Number verification (`computeSafetyNumber`).
  - **Zero-Plaintext Storage**: Server stores opaque `[Encrypted Message]` metadata and per-recipient `EncryptedMessageEnvelope` ciphertexts (`MobileE2eeManager` with `expo-secure-store` on Mobile; `WebE2eeManager` on Web).
- 📱 **Unified Phone Identity, Password & Firebase OTP Auth**:
  - E.164 international phone numbers with 200+ country code selector (preserving test numbers like `0000000001`).
  - Returning logins use **Phone Number + Password** (Argon2id hashed) for instant login without SMS waiting.
  - Registration and Self-Service Password Reset verify phone ownership via **Google Firebase Phone Auth** (10,000 free global SMS/month) or custom HTTP / Twilio / dev mock OTP (`devOtp` autofill banner when `ALLOW_DEV_MOCK_OTP=true`).
- 🤝 **Friend-First Messaging Model**: Users **must** become accepted friends before initiating 1-on-1 private conversations or calls.
- 🔒 **Strict 100-Friend Maximum Limit**: Every user account is strictly capped at 100 accepted friends, enforced atomically at the PostgreSQL transaction level for both sender and recipient.
- 💬 **Real-Time Messaging & Rich Interactions**: Socket.IO transport (optional `@socket.io/redis-adapter`) with live message delivery, typing indicators (`typing:start`/`typing:stop`), live online presence (`user:online`/`user:offline`), client-generated UUID idempotency, 3-state delivery/read receipts (`Sent` / `Delivered` / `Read`) with active-chat unread clearing, emoji reactions (`MessageReaction`), pinned & starred messages (`MessageStar`), forwarding, in-chat search, **text-only 15-minute edit window** (with per-recipient E2EE edit broadcasts, versioned decryption caches, and window-aware hover controls), unified WhatsApp-style **Delete** dialog ("Delete for me" / "Delete for everyone" within 24h), and non-blocking in-app error toasts across Web and Mobile.
- 📎 **Encrypted Media, Documents, Voice Notes & Custom Modal Viewer**: Client-side AES-256-GCM encrypted uploads (`<= 50 MB`, live progress/cancel) for images, videos, audio, and documents when peer E2EE device keys exist (with automatic unencrypted fallback when a peer has not yet linked an E2EE device), inline previews + interactive waveform playback, and a **WhatsApp/Telegram-style Modal Dialog Media & Document Viewer** (`MediaViewerModal.tsx` on Web & Mobile) with pinch/wheel zoom, rotation, scrubbable video & audio waveform players, CSV spreadsheet tables, line-numbered JSON/code previews, PDF reader/inspector, captions, and thumbnail gallery navigation—backed by local disk or S3 / MinIO / Cloudflare R2 (`MediaObject`).
- 👥 **Group Conversations**: Group creation with friends-only member restriction (up to 200 members), role management (Admins/Members), and automatic admin promotion.
- 📁 **Participant-Specific Chat Archiving**: Users can archive chats independently without affecting other participants.
- 📞 **1-on-1 P2P & Group SFU Audio Calling**:
  - **1-on-1 P2P**: WebRTC audio calls with Socket.IO SDP/ICE signaling (`CALL_CANCEL`, `CALL_BUSY`, `CALL_MUTE`), Google STUN / Coturn TURN fallback (RFC 5766), `RTCPeerConnection.getStats()`, audio output routing (`setSinkId`), call timers, and mute/speaker controls.
  - **Group Calls & Live Escalation**: LiveKit SFU group audio rooms (`ExternalE2EEKeyProvider` media frame encryption) with live `P2P -> SFU_GROUP` escalation via **Add Participant** inside active calls (`CallSession`, `CallParticipant`, `CallInvitation`, `CallEvent`).
  - **Persistent Call UX**: Mobile Back/minimize keeps audio alive in a floating mini-call card; mobile and web have call-history screens with one-tap callback. REST call responses are authoritative and reconnect recovery restores outstanding call invitations.
  - **Incoming Call Alerts**: Foreground alerts use Socket.IO; Android background/terminated-state alerts use high-priority FCM HTTP v1 and native Android CallStyle notifications with Answer/Decline actions and full-screen incoming-call UI when Android permits it. Configure backend `FCM_SERVICE_ACCOUNT_JSON` and build/install the native app. iOS push continues to require Expo/APNs credentials. *(By design, Stories/Status and Video Calling are excluded).*
- 📊 **Production Observability & Queues**: Redacted `pino` structured logs, Prometheus `/metrics` (`prom-client`), and `bullmq` background queues with automatic in-memory fallback.
- 🎨 **Centralized Branding (`BrandLogo`)**: Single master brand config (`packages/shared/src/constants/brand.ts`) powering both Web and Mobile logos, names, taglines, and colors.
- 🛡️ **Next.js Admin & Operations Console (`apps/admin`, port `3001`)**: Standalone Next.js 15 App Router admin panel with **Multi-User & Multi-Role RBAC** (`SUPER_ADMIN`, `ADMIN`, `MODERATOR`, `SUPPORT`, `AUDITOR`), user suspension/session revocation/zero-PII permanent deletion, group & conversation moderation, WebRTC/LiveKit call monitoring & force-end, push-device and notification-delivery diagnostics (without displaying raw push tokens), media storage management, E2EE device & OTPK inspection/revocation, **real-time Socket.IO Live Debugging Logs console** (HTTP/Socket/Call/E2EE/Auth/Media/Admin/Error stream + JSON export), immutable `AdminAuditLog` & zero-PII `AccountDeletionAudit` ledger, and system configuration inspector.
- 🗑️ **MASTER PERMANENT ACCOUNT DELETION (Highest Priority)**:
  - Accessible via Settings: **"Permanently Delete My Account"**.
  - Re-authenticates with OTP (`ACCOUNT_DELETION`) and requires exact confirmation phrase: `DELETE MY ACCOUNT PERMANENTLY`.
  - Atomically hard-deletes user record, cascading through profile, sessions, `UserDevice`, `OneTimePreKey`, `EncryptedMessageEnvelope`, friend relationships, group memberships, `CallSession`/`CallRecord`, and messages.
  - Deletes physical encrypted/plaintext `MediaObject` files from disk/S3, purges cache keys, and evicts active sockets immediately (`account:deleted` via `SocketServer.evictUser`).
  - Zero PII retained; anonymous audit record (`AccountDeletionAudit`) stores only execution counters.
  - **Operator cannot recover data.**

---

## 🛠️ Technology Stack

| Layer                 | Technologies                                                  |
| --------------------- | ------------------------------------------------------------- |
| **Mobile App**        | React Native, Expo SDK 52, Expo Router, `expo-secure-store`, `MobileE2eeManager`, TypeScript |
| **Web App**           | React 18, Vite, TailwindCSS, Lucide Icons, Firebase Auth SDK, `livekit-client`, `WebE2eeManager` |
| **Admin Panel**       | Next.js 15 (App Router), React 18, TailwindCSS, Lucide Icons, Socket.IO Live Log Stream, Multi-Role RBAC |
| **Product Website**   | Next.js 15 (App Router), React 18, TailwindCSS, CVA, React Hook Form, Zod, JSON-LD SEO, APK Distribution |
| **Cryptography**      | `@noble/curves` (X25519/Ed25519), `@noble/hashes` (HKDF-SHA256), `@noble/ciphers` (AES-256-GCM / XChaCha20) |
| **Backend**           | Node.js 20, Express.js, Socket.IO, Prisma ORM, Argon2id, Zod, `pino`, `prom-client`, `bullmq` |
| **Database & Storage**| PostgreSQL 16 (Neon.tech / local PG `5433` / Docker), S3 / MinIO / R2 (`@aws-sdk/client-s3`) |
| **Caching & Scaling** | Redis 7 (`ioredis`, `@socket.io/redis-adapter`, BullMQ) with resilient in-memory fallback (`REDIS_ENABLED=false`) |
| **Real-Time & Audio** | Socket.IO, WebRTC (Google STUN / Coturn TURN), LiveKit SFU (`livekit-server-sdk`) |
| **Hosting Stack**     | Render (Docker API), Neon.tech (Postgres), Vercel (Web SPA)   |
| **Monorepo Tooling**  | pnpm 12 workspaces, Turborepo, Vitest, Supertest, tsx         |

---

## 📁 Monorepo Folder Structure

```
messenger/
├── AGENTS.md                    # Complete project instructions & rules for future AI assistants
├── Dockerfile                   # Root multi-stage Docker build (used by Render deployment)
├── render.yaml                  # Render.com service blueprint
├── apps/
│   ├── admin/                   # Next.js 15 (App Router) Admin & Operations Console (port 3001)
│   ├── website/                 # Next.js 15 (App Router) Product Website & Android APK Download Hub (port 3002)
│   │   ├── src/
│   │   │   ├── app/             # Overview, Users, Chats/Groups, Calls, Releases, Media, Devices, Live Debug Logs, Audit, Admins/RBAC, Settings
│   │   │   ├── components/      # AdminShell (role-gated sidebar & layout)
│   │   │   ├── context/         # AdminAuthContext
│   │   │   └── lib/             # api.ts (JWT adminFetch & Socket.IO log stream config)
│   │   └── .env.local           # Local backend API/Socket target (http://localhost:4000)
│   ├── web/                     # React 18 / Vite 3-column WhatsApp-style web client (synced to zookd-messenger-web)
│   │   ├── src/
│   │   │   ├── components/      # AuthScreen, BrandLogo, ChatList, ChatWindow, SidebarRail, FriendsModal, AudioCallModal, SettingsModal, ErrorBoundary
│   │   │   ├── context/         # AuthContext, SocketContext (P2P WebRTC + LiveKit SFU + P2P->SFU escalation)
│   │   │   ├── lib/             # firebase.ts (Phone Auth + reCAPTCHA), e2eeClient.ts (WebE2eeManager)
│   │   │   ├── shared/          # Standalone copy of @messenger/shared for Vercel builds
│   │   │   └── api-client/      # Standalone copy of @messenger/api-client for Vercel builds
│   │   ├── .env.hosted          # Hosted Render API target preset
│   │   ├── .env.local-dev       # Local backend target preset
│   │   └── vite.config.ts       # Local dev server & /api, /socket.io, /uploads, /metrics proxy
│   └── mobile/                  # React Native / Expo mobile client (synced to zookd-messenger-mobile)
│       ├── app/                 # (auth)/login.tsx, otp.tsx, (tabs)/index,friends,calls,archived,settings, chat/[id], call/[id], notifications, group/new
│       ├── components/          # BrandLogo.tsx, MiniCallCard.tsx, CustomDialog.tsx, etc.
│       ├── lib/                 # firebase.ts, e2eeMobile.ts, app-updater.tsx, notifications.ts, call-manager.tsx
│       ├── plugins/             # Android APK updater + FCM CallStyle incoming-call notification config
│       ├── metro.config.js      # Monorepo workspace resolution for Metro bundler
│       └── app.json
├── backend/                     # Node.js / Express / Socket.IO API
│   ├── src/
│   │   ├── config/              # Validated env config (env.ts with booleanEnv parser)
│   │   ├── database/            # Prisma client singleton
│   │   ├── middleware/          # Auth, Validation (ZodTypeAny), Rate-Limiting, ANSI + Pino Metrics Logger, Error Handler
│   │   ├── modules/
│   │   │   ├── auth/            # Login, Register, Reset Password, Send/Verify OTP, Firebase Verify, Demo Seed endpoint
│   │   │   ├── users/           # User profile, privacy settings, push token registration & user search
│   │   │   ├── devices/         # E2EE UserDevice identity keys, signed pre-keys, OTPK replenishment & revocation
│   │   │   ├── admin/           # Multi-role RBAC Admin API, user moderation, call/media/device control & log queries
│   │   │   ├── friends/         # 100-friend limit atomic transaction engine
│   │   │   ├── conversations/   # 1-on-1 private chat with friend validation & unread counts
│   │   │   ├── messages/        # Encrypted envelopes, reactions, pin, star, edits, deletes, receipts
│   │   │   ├── groups/          # Group chat management (friends-only membership)
│   │   │   ├── archive/         # Participant-specific archiving
│   │   │   ├── calls/           # 1-on-1 P2P signaling, LiveKit SFU group calls, P2P->SFU escalation, ICE config
│   │   │   ├── releases/        # F-Droid OTA APK metadata, versionCode update checks, history & signed Neon redirects
│   │   │   ├── notifications/   # Multi-device push dispatch, preferences, delivery logs & APP_UPDATE broadcasts
│   │   │   ├── account-deletion/# MASTER PERMANENT ACCOUNT DELETION ORCHESTRATOR + socket eviction
│   │   │   └── media/           # Local & presigned S3/MinIO/R2 upload/download (<= 50 MB)
│   │   ├── services/            # seed.service.ts, log-buffer.service.ts, sms.service.ts, storage.service.ts, redis.service.ts, metrics.service.ts, queue.service.ts
│   │   ├── sockets/             # Socket.IO server (Redis adapter optional, device rooms, E2EE & WebRTC/LiveKit signaling)
│   │   ├── app.ts               # Express app, dynamic CORS (.vercel.app + localhost), Swagger (/api-docs), Prometheus (/metrics)
│   │   └── server.ts            # HTTP + Socket.IO entrypoint (auto-seeds demo accounts, graceful shutdown)
│   ├── prisma/
│   │   ├── schema.prisma        # PostgreSQL relational schema (users, devices, E2EE envelopes, reactions, stars, media, calls, notifications, app_releases)
│   │   └── seed.ts              # CLI seed script with 5 test users & friendships
│   ├── scripts/
│   │   └── ensure-prisma-client.mjs # Windows-safe Prisma client build guard
│   └── tests/                   # 14 Vitest files (67 tests) + full-backend-audit.ts + modernized-e2e-audit.ts
├── packages/
│   ├── shared/                  # Shared Zod schemas, constants, types, and `@noble/*` E2EE crypto engine (src/crypto/e2ee.ts)
│   └── api-client/              # Universal REST API & Socket.IO client SDK (unwraps server error messages)
├── infrastructure/
│   ├── docker/                  # Docker Compose (PostgreSQL, Redis, MinIO, Coturn, LiveKit, prod compose)
│   ├── livekit/                 # livekit.yaml SFU server configuration
│   ├── coturn/                  # Coturn TURN/STUN configuration (RFC 5766)
│   └── postgres/                # Auto-managed local PostgreSQL data directory (port 5433)
├── scripts/
│   ├── dev.sh / dev.ps1         # Cross-platform full-stack launchers (Linux/macOS & Windows 10)
│   ├── ensure-db.sh / .ps1      # Auto-starts local PostgreSQL on port 5433 (UTF-8) or Docker fallback
│   ├── upload-apk-to-neon.mjs   # 8 MB chunked Neon Object Storage APK uploader + AppRelease & APP_UPDATE DB sync
│   └── generate_user_guide_pdf.py # Generates docs/USER_GUIDE.pdf
└── docs/                        # Complete architecture, E2EE, calling, deployment & user documentation
```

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
5. Start **Backend (`http://localhost:4000`)**, **Web (`http://localhost:5173`)**, **Admin Panel (`http://localhost:3001`)**, and **Expo Metro (`http://localhost:8081`)** concurrently via Turborepo.

### 3. Running Services Individually

#### Arch Linux / macOS
```bash
# Start Backend API & WebSocket Server (auto-starts local PostgreSQL on 5433)
pnpm dev:backend

# Start Web Application (Port 5173)
pnpm dev:web

# Start Next.js Admin Panel (Port 3001)
pnpm dev:admin
# Or build & run Admin Panel in production mode:
pnpm build:admin && pnpm --filter @messenger/admin start

# Start Next.js Product Website & APK Download Hub (Port 3002)
pnpm dev:website
# Or build & run Website in production mode:
pnpm build:website && pnpm --filter @messenger/website start

# Start Mobile Application (Expo Metro on Port 8081)
pnpm dev:mobile
# Auto-install Expo Go SDK 52 (via curl if missing), set adb reverse, and open Android emulator:
pnpm dev:mobile:android
```

#### Windows 10
```powershell
# Start Backend API & WebSocket Server (auto-starts local PostgreSQL on 5433 or Docker/remote DB)
pnpm dev:backend:win

# Start Web Application (Port 5173)
pnpm dev:web

# Start Next.js Admin Panel (Port 3001)
pnpm dev:admin
# Or build & run Admin Panel in production mode:
pnpm build:admin; if ($LASTEXITCODE -eq 0) { pnpm --filter @messenger/admin start }

# Start Next.js Product Website & APK Download Hub (Port 3002)
pnpm dev:website
# Or build & run Website in production mode:
pnpm build:website; if ($LASTEXITCODE -eq 0) { pnpm --filter @messenger/website start }

# Start Mobile Application (Expo Metro on Port 8081)
pnpm dev:mobile
# Auto-install Expo Go SDK 52 (via curl if missing), set adb reverse, and open Android emulator:
pnpm dev:mobile:android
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

### 🛡️ Admin Panel Multi-Role Accounts (`http://localhost:3001`)

| Admin Email | Role | Password | Access Scope |
| :--- | :--- | :--- | :--- |
| `admin@zookd.app` | `SUPER_ADMIN` | `Admin123!` | Full access: users, deletion, groups, calls, media, E2EE, logs, RBAC admin team, config |
| `mod@zookd.app` | `MODERATOR` | `Admin123!` | Suspend/unsuspend users, revoke sessions, moderate groups, force-end calls, logs & audits |
| `support@zookd.app` | `SUPPORT` | `Admin123!` | Read users/chats/calls/media/devices, revoke sessions/devices, view live debug logs |
| `auditor@zookd.app` | `AUDITOR` | `Admin123!` | Read-only Overview, Live Debug Logs, Admin Audit Trail, Zero-PII Deletion Audits & Config |

---

## 📱 Running on Native Platforms

### Web Browser & Admin Console
- **Messenger Web Client**: [http://localhost:5173](http://localhost:5173)
- **Next.js Admin Panel**: [http://localhost:3001](http://localhost:3001) (requires backend running on port `4000`)
- **Product Website & APK Hub**: [http://localhost:3002](http://localhost:3002)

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
# Run unit & crypto/module tests across workspace (Vitest)
pnpm test

# Run full end-to-end backend integration audits (requires running backend on port 4000)
pnpm --filter @messenger/backend exec tsx tests/full-backend-audit.ts
pnpm --filter @messenger/backend exec tsx tests/modernized-e2e-audit.ts
```

Verified suites cover:
- X3DH + Double Ratchet, Group Sender Keys & AES-256-GCM media crypto (`e2ee-crypto.test.ts`)
- Linked E2EE device key management, OTPK replenishment, group calls & escalation (`devices-and-calls.test.ts`)
- Mandatory strict 100-friend limit atomic enforcement (`friend-limit.test.ts`)
- Rejection of stranger messaging & enforcement of text-only message editing (`messaging-rules.test.ts`)
- Appearance preferences sync for theme mode & accent color (`appearance-preferences.test.ts`)
- Password hashing, validation schemas & Firebase verification (`auth-password.test.ts`)
- SMS service providers & E.164 normalization (`sms-service.test.ts`)
- Real-time Socket.IO broadcasts, typing status & idempotency (`realtime-socket.test.ts`)
- Master Account Deletion cascade & zero-PII audit record (`account-deletion.test.ts`)
- Notifications, preferences, delivery telemetry & authoritative call sync (`notifications-and-call-sync.test.ts`)
- F-Droid style Android OTA releases, Neon check/publish & `APP_UPDATE` dispatch (`releases-ota.test.ts`)
- Live HTTP/WebSocket integration & account-eviction audits (`full-backend-audit.ts`, `modernized-e2e-audit.ts`)

---

## 📖 In-Depth Documentation

- **[AI Instructions & Project Rules](./AGENTS.md)** — Complete specification & context for future AI assistants
- **[Admin Panel & Multi-Role RBAC Guide](./docs/admin-panel.md)** — Next.js Admin Console, RBAC permissions & Live Debug Logs
- **[Product Website & Android APK Hub](./docs/website.md)** — Next.js 15 website, centralized design system, SEO/JSON-LD & APK releases
- **[User Guide (Markdown)](./docs/USER_GUIDE.md)** & **[User Guide (PDF)](./docs/USER_GUIDE.pdf)**
- **[Architecture Overview](./docs/architecture.md)** & **[System Architecture Diagram](./docs/architecture/SYSTEM_ARCHITECTURE.md)**
- **[Technology Stack & Rationale](./docs/TECH_STACK.md)** & **[Technology Decisions](./docs/architecture/technology-decisions.md)**
- **[End-to-End Encryption (E2EE)](./docs/security/e2ee.md)**, **[Key Management](./docs/security/key-management.md)** & **[Device Management](./docs/security/device-management.md)**
- **[Messaging Pipeline Overview](./docs/messaging.md)** & **[Real-Time Messaging Details](./docs/messaging/REALTIME_MESSAGING.md)**
- **[Encrypted Media Sharing](./docs/media-sharing.md)** & **[Voice Messages](./docs/voice-messages.md)**
- **[1-on-1 Calling](./docs/individual-calling.md)**, **[Group Calling (LiveKit SFU)](./docs/group-calling.md)**, **[Group Call E2EE](./docs/group-call-e2ee.md)** & **[WebRTC Audio Calling](./docs/audio-calling/WEBRTC_AUDIO_CALLING.md)**
- **[Database Architecture](./docs/database.md)** & **[Database Schema & ERD](./docs/database/DATABASE_SCHEMA.md)**
- **[REST API Reference](./docs/api-reference.md)** & **[Socket.IO Events Reference](./docs/socket-events.md)**
- **[Infrastructure](./docs/infrastructure.md)** & **[Environment Variables](./docs/environment-variables.md)**
- **[Unified Authentication & Firebase Guide](./docs/AUTHENTICATION_AND_FIREBASE.md)** & **[Phone OTP Flow](./docs/authentication/PHONE_OTP_FLOW.md)**
- **[100-Friend Limit & Relationship Engine](./docs/friend-system/FRIEND_LIMIT_100.md)**
- **[Master Permanent Account Deletion](./docs/account-deletion/MASTER_DELETE_ACCOUNT.md)**
- **[Security & Threat Model](./docs/security/SECURITY_AND_PRIVACY.md)**
- **[100% Free Production Hosting Guide](./docs/deployment/FREE_HOSTING_GUIDE.md)**, **[Deployment Overview](./docs/architecture/deployment.md)** & **[Production Deployment Guide](./docs/deployment/DEPLOYMENT_GUIDE.md)**
- **[Testing Overview](./docs/testing.md)**, **[Testing Strategy](./docs/testing/TESTING_STRATEGY.md)** & **[Troubleshooting](./docs/troubleshooting.md)**
- **[Implementation Status](./docs/IMPLEMENTATION_STATUS.md)**
- **[Project-Wide UI/UX & Component Architecture Guidelines](./docs/ui-guidelines.md)** — Reusable component libraries, layouts, forms, tables, accessibility & cross-platform UX across all apps
- **[Project-Wide Theming & Design Tokens Guide](./docs/theming.md)** — Dedicated color tokens, Light/Dark/System modes, 6 accent presets & CSS variables for Web, Mobile, Admin & Website
