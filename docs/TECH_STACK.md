# Zookd Messenger — Technology Stack & Rationale

This document lists **all technologies, frameworks, libraries, protocols, and infrastructure services currently used in Zookd Messenger**, along with exact versions from the workspace and an explanation of **why each technology was chosen** and **where it is used**.

---

## 1. Core Languages & Tooling

| Technology | Version / Spec | Where Used | Why We Use It |
| :--- | :--- | :--- | :--- |
| **TypeScript** | `^5.8.2` | Entire monorepo (`backend`, `apps/web`, `apps/mobile`, `packages/*`) | Enables end-to-end type safety across database models, Zod contracts, API client SDKs, WebSocket payloads, and both Web & Mobile UIs, catching contract mismatches at compile time. |
| **Node.js** | `20` (Docker) / `v18+` | Backend runtime & build tooling | High-concurrency, event-driven I/O runtime ideal for real-time WebSocket (Socket.IO) messaging and WebRTC call signaling while sharing TypeScript code with the frontend. |
| **pnpm (Workspaces)** | `12.19.0` | Monorepo root (`pnpm-workspace.yaml`) | Fast, disk-efficient package manager with strict workspace linking (`@messenger/shared`, `@messenger/api-client`) and `allowBuilds` support for native binaries (`argon2`, `esbuild`, `prisma`). |
| **Turborepo** | `^2.4.4` | Monorepo root (`turbo.json`) | Orchestrates parallel `build`, `dev`, `test`, `typecheck`, and `lint` pipelines across packages while respecting package dependency order (`^build`). |
| **tsx** | `^4.19.3` | `backend` dev, seeding, and integration audit | Runs TypeScript directly with zero manual compile step during local development (`tsx watch src/server.ts`), database seeding (`prisma/seed.ts`), and live E2E audits (`full-backend-audit.ts`). |
| **Bash** | — | `scripts/dev.sh`, `scripts/ensure-db.sh` | Automates one-command local startup (`pnpm dev`): detects Android SDK paths, syncs `.env`, boots local PostgreSQL on port `5433`, builds shared packages, seeds data, and launches all services. |
| **Python 3 + ReportLab** | — | `scripts/generate_user_guide_pdf.py` | Programmatically builds the publication-formatted `docs/USER_GUIDE.pdf` manual with two-pass page numbering and custom typography directly from Python. |

---

## 2. Shared Monorepo Packages (`packages/`)

| Technology / Package | Version | Where Used | Why We Use It |
| :--- | :--- | :--- | :--- |
| **`@messenger/shared`** | `1.0.0` | Shared across Backend, Web, and Mobile | Single source of truth for `BRAND_CONFIG` (Zookd name, colors, SVG logo), business constants (`MAX_FRIENDS_LIMIT = 100`, `MAX_GROUP_MEMBERS_LIMIT = 200`), `SOCKET_EVENTS`, E.164 country codes (`COUNTRIES`, `formatToE164`), TypeScript interfaces, and Zod schemas. |
| **`@messenger/api-client`** | `1.0.0` | Web & Mobile clients | Provides a single `MessengerApiClient` (with automatic JWT refresh token rotation and `extractError()` server-message unwrapping) and `MessengerSocketManager` (auto-reconnecting Socket.IO wrapper with listener persistence). |
| **Zod** | `^3.24.2` | `packages/shared`, `backend`, `apps/web` | Enforces identical runtime validation on both client forms and backend API endpoints (`loginPasswordSchema`, `sendMessageSchema`, `deleteAccountConfirmSchema`), plus strict startup validation of environment variables (`backend/src/config/env.ts`). |
| **Axios** | `^1.8.2` | `packages/api-client`, `apps/web` | Supports clean request/response interceptors needed to queue concurrent `401` API requests while transparently rotating expired JWT access tokens via `/auth/refresh`. |

> **Vercel Standalone Sync Note**: `apps/web` mirrors `packages/shared` and `packages/api-client` into `apps/web/src/shared` and `apps/web/src/api-client` (mapped via `vite.config.ts` and `tsconfig.json`) so the standalone `zookd-messenger-web` repository builds cleanly on Vercel without monorepo `workspace:*` resolution issues.

---

## 3. Web Application (`apps/web`)

| Technology | Version | Where Used | Why We Use It |
| :--- | :--- | :--- | :--- |
| **React & React DOM** | `^18.3.1` | `apps/web/src` | Mature component model and Context API (`AuthContext`, `SocketContext`) for managing real-time chat state, typing indicators, modals, and incoming call overlays cleanly. |
| **Vite** | `^6.2.0` | `apps/web/vite.config.ts` | Ultra-fast HMR local dev server (port `5173`), built-in `/api` and `/socket.io` dev proxy to `:4000`, path alias resolution, and optimized static SPA production builds. |
| **Tailwind CSS (+ PostCSS & Autoprefixer)** | `^3.4.17` | `apps/web` styling | Rapidly builds and maintains the authentic WhatsApp-inspired dark theme (`#111b21`, `#202c33`, `#00a884`) with responsive 3-column desktop and mobile-friendly layouts. |
| **clsx & tailwind-merge** | `^2.1.1` / `^3.0.2` | `apps/web` UI utilities | Safely composes conditional and overridden Tailwind utility classes without CSS specificity conflicts. |
| **Lucide React** | `^0.475.0` | `apps/web/src/components` | Lightweight, consistent vector icon library (phone call buttons, checkmarks, lock/shield badges, group/archive/settings icons) matching `lucide-react-native` on mobile. |
| **Firebase Web SDK (`firebase`)** | `^13.4.0` | `apps/web/src/lib/firebase.ts` | Powers Google Firebase Phone Auth (`signInWithPhoneNumber`) and invisible `RecaptchaVerifier` for free global SMS OTP delivery (10,000 verifications/month) with bot protection. |

---

## 4. Mobile Application (`apps/mobile`)

| Technology | Version | Where Used | Why We Use It |
| :--- | :--- | :--- | :--- |
| **React Native** | `0.76.7` | `apps/mobile` | Delivers native Android and iOS UIs from a single TypeScript codebase while sharing `@messenger/shared` and `@messenger/api-client` with the web app. |
| **Expo SDK 52 (`expo`)** | `~52.0.0` | `apps/mobile` | Streamlines cross-platform development, native permissions (`RECORD_AUDIO`, `MODIFY_AUDIO_SETTINGS`), `google-services.json` integration, and cloud APK/AAB/IPA builds via EAS. |
| **Expo Router** | `~4.0.0` | `apps/mobile/app/` | File-based typed routing (`(auth)/login`, `(auth)/otp`, `(tabs)/index`, `friends`, `archived`, `settings`, `chat/[id]`, `call/[id]`, `group/new`) with automatic deep linking (`zookd://`). |
| **Metro Bundler (`metro.config.js`)** | Expo default | `apps/mobile/metro.config.js` | Configured with monorepo `watchFolders` and `nodeModulesPaths` so pnpm workspace packages resolve cleanly on Android/iOS builds. |
| **React Native Gesture Handler & Reanimated** | `~2.20.2` / `~3.16.1` | `apps/mobile` navigation & UI | Provides 60fps native-thread gestures and screen transitions required by Expo Router stacks and tabs. |
| **React Native Screens & Safe Area Context** | `~4.4.0` / `4.12.0` | `apps/mobile` layouts | Uses native navigation primitives and respects device notches/status bars across iOS and Android devices. |
| **React Native SVG (`react-native-svg`)** | `15.8.0` | `apps/mobile/components/BrandLogo.tsx` | Renders the centralized `BRAND_CONFIG.logoSvg` vector logo crisply at any screen density on iOS and Android. |
| **React Native Web (`react-native-web`)** | `~0.19.13` | `apps/mobile` web target | Enables previewing or running Expo screens in a browser during development (`expo start --web`). |
| **Lucide React Native** | `^0.475.0` | `apps/mobile/app/` | Keeps mobile iconography visually identical to the Web client. |
| **Firebase SDK (`firebase`)** | `^13.4.0` | `apps/mobile/lib/firebase.ts` | Integrates Google Firebase Phone Authentication on mobile alongside `google-services.json` (`com.zookd.messenger`). |
| **Expo Constants, Linking & Status Bar** | `~17.0.3` / `~7.0.3` / `~2.0.0` | `apps/mobile` | Reads runtime config, handles deep links, and styles the dark status bar to match the WhatsApp dark theme. |

---

## 5. Backend API, Security & Real-Time Engine (`backend/`)

| Technology | Version | Where Used | Why We Use It |
| :--- | :--- | :--- | :--- |
| **Express.js** | `^4.21.2` | `backend/src/app.ts`, `modules/*` | Lightweight, proven HTTP framework for the modular REST API (`/api/v1/auth`, `users`, `friends`, `conversations`, `messages`, `groups`, `archive`, `calls`, `account-deletion`, `media`) and static `/uploads` serving. |
| **Socket.IO** | `^4.8.1` | `backend/src/sockets/socket.server.ts` | Enables low-latency bidirectional WebSocket communication with automatic reconnection, JWT handshake auth, room-based routing (`user:<id>`, `conversation:<id>`), typing indicators, delivery/read receipts, WebRTC signaling, and instant `account:deleted` eviction. |
| **Prisma ORM & Client** | `^5.22.0` | `backend/prisma/schema.prisma`, `backend/src/database/prisma.ts` | Provides type-safe PostgreSQL queries, schema-as-code, cascading deletes, and ACID `$transaction` blocks critical for atomic **100-friend limit enforcement** and **Master Permanent Account Deletion**. |
| **Argon2 (`argon2`)** | `^0.41.1` | `auth.service.ts`, `account-deletion.service.ts`, `seed.service.ts` | Uses memory-hard **Argon2id** hashing (PHC winner, RFC 9106) for user passwords, 6-digit OTPs, and stored refresh tokens—protecting credentials against GPU/ASIC brute-force attacks. |
| **JSON Web Tokens (`jsonwebtoken`)** | `^9.0.2` | `auth.service.ts`, `auth.middleware.ts`, `socket.server.ts` | Issues stateless 15-minute access tokens and 30-day rotating refresh tokens to authenticate both REST requests and Socket.IO handshakes. |
| **Helmet** | `^8.0.0` | `backend/src/app.ts` | Sets HTTP security headers (HSTS, `X-Content-Type-Options: nosniff`, `X-Frame-Options`, CORP) to harden the Express API against common web vulnerabilities. |
| **cors** | `^2.8.5` | `backend/src/app.ts` | Enforces dynamic origin validation—automatically permitting configured `CORS_ORIGINS`, `localhost`, `127.0.0.1`, and `*.vercel.app` deployments with credentials. |
| **express-rate-limit** | `^7.5.0` | `backend/src/middleware/rate-limiter.middleware.ts` | Protects endpoints against abuse: `generalLimiter` (300 req / 15 min per IP) and `otpLimiter` (max 3 OTP requests / min per IP) to stop SMS spam and brute-forcing. |
| **Multer** | `^1.4.5-lts.1` | `backend/src/modules/media/media.routes.ts` | Parses `multipart/form-data` uploads cleanly with a `25 MB` file-size cap for chat media and attachments. |
| **ioredis** | `^5.4.2` | `backend/src/services/redis.service.ts` | Connects to Redis 7 when `REDIS_ENABLED=true` for multi-instance caching/key purging, while gracefully falling back to a built-in in-memory `Map` store when `REDIS_ENABLED=false`. |
| **Swagger UI Express** | `^5.0.1` | `backend/src/app.ts` (`/api-docs`) | Serves interactive OpenAPI 3.0 documentation directly from the backend for quick API inspection and testing. |
| **dotenv & uuid** | `^16.4.7` / `^11.0.5` | `backend/src/config/env.ts`, services | Loads `.env` configuration in local dev and generates RFC-compliant UUIDs. |

---

## 6. Databases, Caching, Media Storage & Voice Calling Infrastructure

| Technology | Version / Standard | Where Used | Why We Use It |
| :--- | :--- | :--- | :--- |
| **PostgreSQL** | `16` (`postgres:16-alpine` / Neon) | Primary database (`schema.prisma`) | Rock-solid relational ACID database for strict foreign-key cascades (essential for zero-PII Master Account Deletion), unique constraints (`phoneNumber`, `[userId, friendId]`), and serializable/transactional friend-limit checks. |
| **Redis** *(Optional)* | `7` (`redis:7-alpine`) | `redis.service.ts`, `docker-compose.yml` | Optional high-speed cache and ephemeral state store for multi-instance scaling; disabled cleanly by default in `$0` single-instance mode via `REDIS_ENABLED=false` (uses in-memory fallback). |
| **WebRTC (Peer-to-Peer Audio)** | W3C / IETF (`DTLS-SRTP`, Opus) | `SocketContext.tsx`, `socket.server.ts`, `calls.service.ts` | Enables low-latency, encrypted peer-to-peer 1-on-1 audio calling directly between browsers/devices without routing voice media through the backend API server. |
| **Google Public STUN** | `stun.l.google.com:19302` | `env.ts`, `render.yaml`, `docker-compose*.yml` | Zero-cost public STUN discovery so WebRTC peers behind standard home/office NATs can discover their public IP/port and establish direct P2P audio. |
| **Coturn (STUN/TURN Server)** | `coturn/coturn:latest` (RFC 5766) | `infrastructure/coturn/turnserver.conf`, `docker-compose*.yml` | Provides self-hosted STUN and authenticated TURN media relay (`3478` UDP/TCP, `5349` TLS) for clients behind strict symmetric NATs or corporate/carrier firewalls where direct P2P fails. |
| **Local Storage / MinIO / S3 / R2** | `minio/minio:latest` | `storage.service.ts`, `env.ts`, `docker-compose.yml` | `storage.service.ts` currently saves uploaded attachments/avatars to local disk (`./uploads`) for simple zero-cost dev; Docker Compose (`minio`) and S3/R2 env variables in `env.ts` prepare the stack for persistent external object storage. |

---

## 7. Authentication & SMS Providers

| Technology / Provider | Role | Where Used | Why We Use It |
| :--- | :--- | :--- | :--- |
| **Google Firebase Phone Auth** | Primary global SMS OTP | `apps/web/src/lib/firebase.ts`, `apps/mobile/lib/firebase.ts`, `auth.service.ts` | Delivers SMS OTPs globally across 200+ countries with **10,000 free verifications/month** and built-in bot/abuse protection; backend verifies ID tokens via Google's `tokeninfo` endpoint without needing service account JSON files. |
| **Custom HTTP SMS Gateway** | Zero-cost / regional SMS fallback | `backend/src/services/sms.service.ts` (`CustomHttpSmsProvider`) | Template-driven HTTP client supporting free Android-phone SMS gateways as well as regional providers (MSG91, Fast2SMS, Textlocal, Vonage, Infobip). |
| **Twilio SMS** | Commercial carrier SMS | `backend/src/services/sms.service.ts` (`TwilioSmsProvider`) | Production-grade carrier SMS dispatch via Twilio REST API when enterprise SLA delivery is needed. |
| **Dev Mock SMS (`ALLOW_DEV_MOCK_OTP`)** | Local / QA testing | `sms.service.ts`, `auth.service.ts` | Prints OTPs to console, returns `devOtp` in API responses for one-tap autofill in UI, and accepts `123456` so QA/dev testing never blocks on paid SMS credits. |

---

## 8. Testing & Quality Assurance

| Technology | Version | Where Used | Why We Use It |
| :--- | :--- | :--- | :--- |
| **Vitest** | `^3.0.7` | `backend/tests/*.test.ts` | Fast, TypeScript/ESM-native unit & integration test runner verifying the 100-friend atomic cap, stranger-messaging block, password/Firebase auth, SMS normalization, Socket.IO broadcasts, and Master Account Deletion. |
| **Supertest** | `^7.0.0` | `backend/package.json` | HTTP assertion library for testing Express routes and middleware without binding network ports in unit tests. |
| **Custom Live E2E Audit (`full-backend-audit.ts`)** | `tsx` + `socket.io-client` | `backend/tests/full-backend-audit.ts` | Exercises the full live REST + Socket.IO + PostgreSQL lifecycle (health, OTP, registration, password login, friend limits, real-time messaging, groups, archiving, and permanent account deletion) against a running server. |

---

## 9. Containerization, Reverse Proxy & Cloud Hosting

| Technology / Service | Where Configured | Why We Use It |
| :--- | :--- | :--- |
| **Docker (Multi-Stage Alpine)** | Root `Dockerfile`, `backend/Dockerfile`, `apps/web/Dockerfile`, `docker-compose*.yml` | Produces small, reproducible `node:20-alpine` and `nginx:alpine` images with OpenSSL/libc6-compat for Prisma, building `@messenger/shared`, `@messenger/api-client`, and `@messenger/backend` cleanly. |
| **Nginx (`nginx:alpine`)** | `infrastructure/docker/nginx.conf`, `apps/web/Dockerfile` | Serves the Vite web SPA in self-hosted Docker Compose deployments with gzip compression, 1-year static asset caching, SPA history fallback (`try_files`), and security headers. |
| **Render.com** | `render.yaml` + root `Dockerfile` | Hosts the Dockerized Node.js backend + Socket.IO WebSocket server (`https://zookd-messenger-project.onrender.com`) on a \$0/month free tier, automatically running `prisma db push` on boot. |
| **Neon.tech** | `DATABASE_URL` | Hosts serverless PostgreSQL 16 with SSL and pooled connections on a \$0/month free tier with zero credit card required. |
| **Vercel** | `apps/web` (`zookd-messenger-web`) | Hosts the React/Vite SPA on a global edge CDN with automatic preview/production deploys (`*.vercel.app` auto-allowed by backend CORS). |
| **Expo Application Services (EAS)** | `apps/mobile` (`eas-cli`) | Builds signed native Android (APK/AAB) and iOS (IPA) binaries in the cloud without requiring local macOS/Xcode for every release. |
