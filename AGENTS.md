# AGENTS.md — Zookd Messenger Project Instructions & Context for Future AI

> **Read this file first.** This document preserves **all product requirements, architectural rules, UI/UX standards, bug-fix lessons, operational workflows, and explicit instructions** given by the project owner (`Shashank`) across development sessions so any future AI coding assistant can continue work seamlessly without regressions or repeated mistakes.

---

## 1. Core Product Identity & Non-Negotiable Rules

### 1.1 Application Identity & Branding
- **Application Name**: **Zookd Messenger** (`zookd messenger`)
- **Centralized Branding Requirement**:
  - Brand identity MUST remain centralized so changing app name, tagline, colors, or logo SVG in one place updates both Web and Mobile apps.
  - **Master Config**: [`packages/shared/src/constants/brand.ts`](packages/shared/src/constants/brand.ts) (`BRAND_CONFIG`) and synced [`apps/web/src/shared/constants/brand.ts`](apps/web/src/shared/constants/brand.ts).
  - **Web Component**: [`apps/web/src/components/brand/BrandLogo.tsx`](apps/web/src/components/brand/BrandLogo.tsx)
  - **Mobile Component**: [`apps/mobile/components/BrandLogo.tsx`](apps/mobile/components/BrandLogo.tsx)
- **Target Platforms (All connected to shared PostgreSQL + Express + Socket.IO APIs)**:
  1. **Android** (React Native + Expo SDK 52 + Expo Router)
  2. **iOS** (React Native + Expo SDK 52 + Expo Router)
  3. **Web Browser** (React 18 + Vite + TailwindCSS)

### 1.2 UI / UX Direction
- **WhatsApp-Inspired UI & Appearance Preferences**: The UI across both Web and Mobile MUST look and feel like **WhatsApp** (defaulting to dark theme `#111b21` / `#202c33` and WhatsApp teal-green `#00a884` `emerald` accent, 3-column desktop web layout, clean message bubbles, delivery/read tick states, inline chat audio call button), while supporting user-selectable **System / Dark / Light theme mode** (`themeMode`: `'DARK' | 'LIGHT' | 'SYSTEM'`) and **12 curated primary accent colors** (`primaryColor`: `'emerald' | 'teal' | 'ocean' | 'sky' | 'indigo' | 'violet' | 'fuchsia' | 'pink' | 'rose' | 'coral' | 'amber' | 'slate'`) rendered as clean icon-only mode buttons and circular swatches (no mode/color names in UI), persisted on `UserProfile` via `PATCH /api/v1/users/me/appearance` and mirrored in `apps/admin` & `apps/website`.
  - *(Historical note: Yellow was briefly requested during early prototyping, then superseded by WhatsApp styling `#00a884` as the default primary accent).*
- **Voice Calling UI Requirement**: Every private 1-on-1 chat header MUST include an accessible **Voice/Audio Call button** on both Web and Mobile.

### 1.3 Strictly Included vs. Excluded Features
- **Included Features**:
  - **End-to-End Encryption (E2EE)**: X3DH + Double Ratchet (1-on-1) and Group Sender Keys via `@noble/curves`, `@noble/hashes`, and `@noble/ciphers` (`packages/shared/src/crypto/e2ee.ts`), `UserDevice` & `OneTimePreKey` management (`/api/v1/devices`), server-blind `[Encrypted Message]` persistence with per-recipient `EncryptedMessageEnvelope`, 60-digit Safety Number verification, `WebE2eeManager` (`apps/web/src/lib/e2eeClient.ts`), and `MobileE2eeManager` (`apps/mobile/lib/e2eeMobile.ts` backed by `expo-secure-store`).
  - **1-on-1 & Group Real-Time Messaging**: WebSocket instant updates (optional `@socket.io/redis-adapter`), typing indicators (`typing:start` / `typing:stop`), live online presence (`user:online` / `user:offline`), 3-state delivery & read receipts (`SENT` ✓, `DELIVERED` ✓✓, `READ` blue ✓✓) with active-chat unread clearing, emoji reactions (`MessageReaction`), pinned & starred messages (`MessageStar`), forwarding, in-chat search, **text-only message editing within 15 min** (enforced in backend `MessagesService.editMessage`, Web & Mobile UI hover/sheet controls within `MESSAGE_EDIT_WINDOW_MINUTES`, per-recipient E2EE `MESSAGE_EDITED` broadcasts, and `updatedAt`-versioned decryption caches), and a **unified WhatsApp-style Delete confirmation modal** (`Delete for me` or `Delete for everyone` within 24h via `Trash2`—no separate `Hide` button), with full Web & Mobile feature parity (`apps/mobile/app/chat/[id].tsx`, `chats`/`archived`/`friends`/`settings` screens, `MobileE2eeManager`).
  - **Encrypted Media, Documents & Voice Messages**: Client-side AES-256-GCM encrypted uploads (`<= 50 MB`) with progress/cancel UI when peer E2EE device keys exist (`hasRemotePeerDevices()`), with automatic unencrypted upload fallback (`uploadPlainMedia()`) when a recipient has no active E2EE device yet, inline image/video/audio previews and structured document cards on Web (`EncryptedMediaCard`, `PlainAttachmentCard`, `ChatList` previews, Vite `/uploads` proxy) and Mobile (`apps/mobile/app/chat/[id].tsx` + `expo-document-picker` + `e2eeMobile.ts`), plus MediaRecorder / `expo-av` voice notes (`1x`/`1.5x`/`2x` playback speed), stored via local filesystem or S3/MinIO/R2 (`MediaObject` + presigned upload/download URLs).
  - **Audio & Video Calling (1-on-1 P2P + Group SFU/Mesh Conferencing + Live Escalation)**: Peer-to-peer **WebRTC Audio & Video Calling** (Socket.IO SDP/ICE signaling, Google STUN / Coturn TURN fallback, camera on/off + flip camera, mid-call audio-to-video upgrade, screen sharing on Web, `getStats()` rolling quality telemetry, `setSinkId` / `CallAudioBridge`, speaker/earpiece/Bluetooth routing, timer, call history), **LiveKit SFU Group Voice & Video Conferencing** (`livekit-server-sdk`, `livekit-client`, `@livekit/react-native`, `ExternalE2EEKeyProvider` media frame encryption, automatic `WEBRTC_MESH` fallback), and seamless live **`P2P -> SFU_GROUP`** conference escalation (`CallSession`, `CallParticipant`, `CallInvitation`, `CallEvent`).
  - **Group Conversations**: Up to 200 members, **friends-only membership restriction**, Admin/Member roles, automatic `GROUP_KEY_ROTATED` events on membership changes.
  - **Participant-Specific Chat Archiving**: Archiving a chat hides it only for the archiving user; other participants are unaffected.
- **Explicitly Excluded Features (DO NOT ADD unless asked)**:
  - **NO Stories / Status feature**

### 1.4 Privacy & Relationship Constraints
1. **Editable Per-User Friend Limit (Default 100)**:
   - Every user account defaults to **100 accepted friends** (`User.maxFriends = 100`, default `MAX_FRIENDS_LIMIT = 100`).
   - Admins (`SUPER_ADMIN` / `ADMIN` with `users:limit`) can edit each user's individual `maxFriends` limit (`PATCH /api/v1/admin/users/:id/friend-limit`), synchronized in real time via `SOCKET_EVENTS.USER_FRIEND_LIMIT_UPDATED`.
   - Enforced atomically inside PostgreSQL transactions on BOTH sender and recipient when accepting friend requests, AND enforced before adding new friends or sending messages to pending/non-friend users once `friendCount >= maxFriends`.
2. **Friend-Request Message Flow & Friendship Prerequisite**:
   - Strangers without any friendship or pending friend request cannot start a chat or message each other (`400` on REST & blocked on Socket.IO).
   - Once User A sends a **Friend Request** (`PENDING`) to User B (and User A has not reached their `maxFriends` limit), User A can open the 1-on-1 chat and send message(s) so the chat immediately appears in both User A (`PENDING_SENT`) and User B (`PENDING_RECEIVED`) chat lists.
   - Until User B **Accepts** the friend request, User B can read User A's messages and sees **Accept**, **Decline**, and **Block** controls inside the chat, while **replying and Audio Calling remain locked** until accepted. Once accepted, both become bidirectional friends and 2-way messaging + calling unlock immediately.

### 1.5 Authentication, Phone Identity & Password Flows
- **Phone Number Root Identity (E.164)**:
  - Users sign up and sign in using their **Country Code selector dropdown** + phone number formatted to E.164 (`formatToE164`).
  - **Important Bug-Fix Rule**: `formatToE164` MUST preserve leading-zero test numbers (e.g. `+1` + `0000000001` $\rightarrow$ `+10000000001`, only stripping a single trunk `0` when > 10 digits without `00`).
- **Unified Auth Architecture**:
  - **Sign Up**: Country code + phone number $\rightarrow$ 6-digit OTP verification (Google Firebase Phone Auth primary + backend SMS/OTP fallback) + **User sets Password** (min 6 chars) + optional Display Name (`POST /api/v1/auth/register`).
  - **Returning Login**: Phone number + **Password** (`POST /api/v1/auth/login`) so returning logins never wait on SMS delivery.
  - **Forgot / Reset Password**: Phone number $\rightarrow$ checks account exists (`RESET_PASSWORD` purpose) $\rightarrow$ verifies OTP $\rightarrow$ sets new password (`POST /api/v1/auth/reset-password`) & logs user in cleanly.
  - **Google Firebase Phone Auth**: Free global SMS delivery (10,000 verifications/month) via `firebase/auth` (web reCAPTCHA + mobile `google-services.json`), exchanging `idToken` at `POST /api/v1/auth/firebase-verify`. Also supports zero-cost `custom_http` Android SMS gateway or Twilio/AWS SNS.
  - **Dev / Testing OTP UX**: When `ALLOW_DEV_MOCK_OTP=true`, backend returns `devOtp` in `/auth/send-otp` response and web/mobile UI displays a **"Demo OTP Code / Tap to autofill"** banner + **"⚡ Get Instant Test Code"** button so testing works without paying for SMS. Backend also accepts `123456` in dev mode.
  - **Human-Readable Error Unwrapping**: `MessengerApiClient.extractError()` unwraps `error.response.data.message` so UI displays exact server messages instead of raw Axios strings like `Request failed with status code 400`.

### 1.6 MASTER PERMANENT ACCOUNT DELETION (Highest Priority)
- Every user MUST have a **"Permanently Delete My Account"** button in Settings.
- Requires **OTP re-authentication** (`POST /api/v1/account-deletion/request`) AND exact typed confirmation phrase: **`DELETE MY ACCOUNT PERMANENTLY`** (`POST /api/v1/account-deletion/confirm`).
- **Zero-PII Irreversible Purge Guarantee**:
  - Atomically hard-deletes user record in PostgreSQL, cascading through profile, sessions, `UserDevice`, `OneTimePreKey`, `EncryptedMessageEnvelope`, `MessageReaction`, `MessageStar`, friendships, friend requests, receipts, `CallSession`/`CallParticipant`/`CallInvitation`/`CallRecord`, and push tokens.
  - Transfers Group Admin role (or deletes empty groups), deletes 1-on-1 private conversations, deletes physical avatars and encrypted/plaintext `MediaObject` attachments from disk/S3/MinIO/R2, purges Redis/in-memory cache keys, and immediately disconnects/evicts active sockets via `SocketServer.getInstance()?.evictUser(userId)` (`account:deleted` event).
  - Creates **only** an anonymous `AccountDeletionAudit` record containing UUID `jobId`, timestamps, and aggregate counts — **ZERO PII**.
  - **The operator MUST NOT be able to recover any deleted user data.** Account resets cleanly as if it never existed.

---

## 2. Repository Architecture, Standalone Sync & Git Rules

### 2.1 Multi-Repo Synchronization Topology
This workspace contains **three Git repositories** tied to separate GitHub remotes (all kept on `main`):

| Path | GitHub Remote | Purpose |
| :--- | :--- | :--- |
| `/` (Monorepo Root) | `git@github.com:ItTeamMaaricha/zookd-messenger-project.git` | Full monorepo (Backend, Shared, API Client, Docs, Infra, Scripts, Render Docker deploy) |
| `/apps/web` | `git@github.com:ItTeamMaaricha/zookd-messenger-web.git` | Standalone React/Vite web repo deployed directly on Vercel |
| `/apps/mobile` | `git@github.com:ItTeamMaaricha/zookd-messenger-mobile.git` | Standalone React Native / Expo mobile repo |

### 2.2 CRITICAL: Vercel & Standalone `apps/web` Rule
- When Vercel builds `ItTeamMaaricha/zookd-messenger-web`, it does **not** have access to monorepo sibling directories (`../../packages/*`), and `npm install` fails if `package.json` contains `"workspace:*"` references.
- **Therefore, `apps/web` is intentionally self-contained**:
  - `apps/web/vite.config.ts` aliases `@messenger/shared` $\rightarrow$ `./src/shared` and `@messenger/api-client` $\rightarrow$ `./src/api-client`.
  - `apps/web/tsconfig.json` & `apps/web/package.json` use local path aliases rather than `workspace:*`.
  - **Rule for Future AI**: Whenever you modify `packages/shared/` or `packages/api-client/`, **ALWAYS mirror/sync those changes into `apps/web/src/shared/` and `apps/web/src/api-client/`** and verify standalone `apps/web` builds cleanly (`cd apps/web && npm run build`).
- Maintain clean `.gitignore` files in **all three repos** (ignoring `node_modules`, `dist`, `.env`, uploads, build artifacts). Do not push secrets or `.env` files to GitHub.

### 2.3 Expo / Mobile Monorepo Resolution Rule
- Mobile uses `apps/mobile/metro.config.js` configured with `watchFolders` (monorepo root) and `nodeModulesPaths` (both `apps/mobile/node_modules` and root `node_modules`) so `pnpm dev:mobile` works cleanly under pnpm symlinks.
- `apps/mobile/app/_layout.tsx` uses `resolveHostUrl()` to automatically translate `localhost` $\rightarrow$ `10.0.2.2` on Android so Android Studio emulators reach the local backend automatically.

---

## 3. Local Development, Database & Environment Switching

### 3.1 One-Command Startup & Auto-Database Engine
- **Arch Linux / macOS (`pnpm dev`)**: Executes `scripts/dev.sh`, which:
  1. Auto-detects `ANDROID_HOME` (`~/Android/Sdk` or `~/Android/sdk`) and adds `platform-tools` + `emulator` to `PATH`.
  2. Copies `.env` to `backend/.env` (creating `.env` from `.env.example` if absent).
  3. Runs `scripts/ensure-db.sh` to auto-initialize/start local PostgreSQL on **port `5433`** (`infrastructure/postgres/data`, clearing any stale `postmaster.pid`).
  4. Builds `@messenger/shared`, `@messenger/api-client`, generates Prisma client, pushes schema, and runs `db:seed`.
  5. Starts Backend (`4000`), Web (`5173`), and Expo Metro (`8081`) via Turborepo.
- **Windows 10 (`pnpm dev:win`)**: Executes `scripts/dev.ps1` + `scripts/ensure-db.ps1` with the same workflow adapted for PowerShell (`%LOCALAPPDATA%\Android\Sdk`, `pg_ctl.exe` lookup using `initdb -E UTF8 --locale=C` / `createdb -E UTF8` or Docker/remote DB fallback, `pnpm exec prisma db push --skip-generate`). `backend/package.json` runs `backend/scripts/ensure-prisma-client.mjs` after `tsc` to avoid Windows Prisma query-engine `EPERM` DLL locks during `pnpm build`.
- **`pnpm dev:backend` (Linux) / `pnpm dev:backend:win` (Windows 10)**: Runs `scripts/ensure-db.sh` or `scripts/ensure-db.ps1` before starting `tsx watch src/server.ts`.
- **PostgreSQL Port Note**: Local workspace PostgreSQL uses **port `5433`** (`DATABASE_URL=postgresql://messenger:messenger_password@localhost:5433/messenger_db?schema=public`) in active local `.env`. (`infrastructure/docker/docker-compose.yml` uses port `5432` if Docker Compose is used).
- **Redis Fallback Parsing**: `backend/src/config/env.ts` MUST parse booleans using `booleanEnv(default)` instead of Zod's `z.coerce.boolean()` (because `z.coerce.boolean()` treats the string `"false"` as `true`!). With `REDIS_ENABLED=false`, the backend cleanly uses in-memory fallbacks across `redis.service.ts`, `queue.service.ts` (BullMQ), and `SocketServer` (no `@socket.io/redis-adapter`) with zero `ECONNREFUSED 127.0.0.1:6379` log spam.

### 3.2 Switching Web App Between Local & Hosted Backends
Use the root package scripts in `package.json`:
- **Connect Web to Hosted Render API** (`https://zookd-messenger-api.onrender.com`):
  ```bash
  pnpm use:hosted      # Arch Linux / macOS
  pnpm use:hosted:win  # Windows 10
  ```
- **Connect Web to Local Backend API** (`http://localhost:4000`):
  ```bash
  pnpm use:local       # Arch Linux / macOS
  pnpm use:local:win   # Windows 10
  ```
*(These copy `apps/web/.env.hosted` or `apps/web/.env.local-dev` into `apps/web/.env`; Vite restarts/reloads accordingly).*

### 3.3 Seeded Demo Accounts (Local & Hosted)
Both `backend/prisma/seed.ts` (CLI reset+seed) and `backend/src/services/seed.service.ts` (idempotent auto-seed on backend startup + `ALL /api/v1/auth/seed-demo-accounts`) ensure these 5 demo accounts exist:

| Display Name | Username | Phone Number | Accepted Dev/Demo Passwords | Notes |
| :--- | :--- | :--- | :--- | :--- |
| **Alice Johnson** | `alice` | `+10000000001` | `password123` / `Password123!` | Friend with Bob & Shashank |
| **Alice (QA Test)** | `alicetest` | `+1000000001` | `password123` / `Password123!` | 9-digit US QA fast-test number |
| **Bob Smith** | `bob` | `+10000000002` | `password123` / `Password123!` | Friend with Alice & Shashank |
| **Charlie Davis** | `charlie` | `+10000000003` | `password123` / `Password123!` | Pending friend request $\rightarrow$ Alice |
| **Shashank** | `shashank` | `+918004669175` | `password123` / `Password123!` | India `+91`, friend with Alice & Bob |

- **Password Compatibility Note**: In `backend/src/modules/auth/auth.service.ts`, when `ALLOW_DEV_MOCK_OTP` is enabled, `loginWithPassword()` accepts both `password123` and `Password123!` interchangeably for accounts seeded with the default demo password.
- **Remote Seed Verification Endpoint**: `GET` or `POST` `https://zookd-messenger-api.onrender.com/api/v1/auth/seed-demo-accounts` idempotently seeds/resets demo accounts on any connected database.

---

## 4. Production Hosting & Observability Standards

- **Backend Production URL (Render)**: `https://zookd-messenger-api.onrender.com`
  - Built via root [`Dockerfile`](Dockerfile) and [`render.yaml`](render.yaml) (`region: singapore`, `KEEP_ALIVE_ENABLED=true`, `SKIP_DB_PUSH_ON_BOOT=true`).
  - Render **Root Directory** MUST remain blank (`.`) so the monorepo `packages/` and `backend/` copy cleanly.
  - `backend/tsconfig.json` keeps `noImplicitAny: false` or typed Prisma transaction callbacks compatible with Docker `tsc` builds, and `pnpm-workspace.yaml` configures `allowBuilds` for pnpm 12 (`argon2`, `esbuild`, `@prisma/engines`, `prisma`).
  - Dynamic CORS in `backend/src/app.ts` and `backend/src/sockets/socket.server.ts` allows `*`, `CORS_ORIGINS`, `localhost`, `127.0.0.1`, and `*.vercel.app` origins automatically.
- **Database & Storage**: Neon Serverless Postgres (`ap-southeast-1` Singapore, `DATABASE_URL` pooled + `DATABASE_URL_UNPOOLED` `directUrl`) and Neon Object Storage (`STORAGE_DRIVER=neon`, private `uploads` bucket). With `SKIP_DB_PUSH_ON_BOOT=true`, push schema changes with `pnpm --filter @messenger/backend exec prisma db push --skip-generate` or set `SKIP_DB_PUSH_ON_BOOT=false` for one deploy.
- **Console Logging & Observability**:
  - `backend/src/middleware/logger.middleware.ts` MUST log all HTTP requests with timestamp, color-coded HTTP method, URL, status code, duration (ms), phone/user context, and error reason, while recording Prometheus metrics via `metrics.service.ts` (`GET /metrics`) and structured redacted logs via `pino`.
  - `backend/src/sockets/socket.server.ts` logs WebSocket connections, disconnections, E2EE message/device/key-rotation events, typing events, and 1-on-1 WebRTC / LiveKit SFU call signaling.

---

## 5. Engineering & Workflow Standards for Future AI

1. **Always implement real working changes** — never stop at plans, folder stubs, or placeholder functions.
2. **Real-Time Consistency**: Ensure socket events update messages, E2EE envelopes, reactions, pins, typing indicators, receipts, friend requests, and calls immediately in UI without requiring page reloads or re-opening chats.
3. **Mandatory Documentation Synchronization on Every Change**:
   - **Whenever you make code, feature, bug-fix, UI, API, schema, or workflow changes, you MUST also update the corresponding project documentation in the same task**:
   - Update [`docs/IMPLEMENTATION_STATUS.md`](docs/IMPLEMENTATION_STATUS.md) after significant fixes, phases, or behavior changes.
   - Update [`README.md`](README.md) and affected topic files in [`docs/`](docs/) (e.g., `ui-guidelines.md`, `theming.md`, `messaging.md`, `admin-panel.md`, `media-sharing.md`, `api-reference.md`, `testing.md`) whenever routes, UI behavior, scripts, env vars, or workflows change.
   - Keep [`docs/USER_GUIDE.md`](docs/USER_GUIDE.md) and [`scripts/generate_user_guide_pdf.py`](scripts/generate_user_guide_pdf.py) updated (and regenerate [`docs/USER_GUIDE.pdf`](docs/USER_GUIDE.pdf) via `python3 scripts/generate_user_guide_pdf.py` / `python scripts/generate_user_guide_pdf.py` when `reportlab` is installed) whenever user-facing behavior changes.
   - Keep `AGENTS.md` updated whenever the project owner introduces new permanent rules, UX expectations, or architectural decisions.
4. **Verification Gate**: After code changes, run relevant typechecks (`pnpm typecheck`), builds (`pnpm build`), Vitest suite (`pnpm test` — 14 test files / 67 tests), and live backend integration audits (`pnpm --filter @messenger/backend exec tsx tests/full-backend-audit.ts` and `pnpm --filter @messenger/backend exec tsx tests/modernized-e2e-audit.ts` against running backend) before reporting completion.
