# Messenger: Production-Ready Cross-Platform Messaging Application

A secure, private messaging application engineered for **Android**, **iOS**, and **Desktop/Mobile Web browsers**, inspired by WhatsApp and Facebook Messenger.

Built with a unified TypeScript monorepo, **React Native (Expo)**, **React 18 (Vite)**, **Node.js (Express)**, **PostgreSQL (Prisma ORM)**, **Socket.IO**, and **WebRTC**.

---

## 🌟 Key Features

- 📱 **Phone Number Identity & OTP Authentication**: E.164 phone number formatting, Argon2id hashing, rate limiting, and dev OTP fallback.
- 🤝 **Friend-First Messaging Model**: Users **must** become accepted friends before initiating 1-on-1 private conversations.
- 🔒 **Strict 100-Friend Maximum Limit**: Every user account is strictly capped at 100 accepted friends, enforced atomically at the database transaction level.
- 💬 **Real-Time Messaging**: Socket.IO transport, client-generated UUID idempotency, delivery and read receipts, typing indicators, presence, and message attachments.
- 👥 **Group Conversations**: Group creation with friends-only member restriction, role management (Admins/Members), and ownership transfer.
- 📁 **Participant-Specific Chat Archiving**: Users can archive chats independently without affecting the status for other participants.
- 📞 **WebRTC Peer-to-Peer Audio Calling**: P2P audio calls with Socket.IO signaling, STUN/TURN fallback support (RFC 5766), active call timers, and mute controls.
- 🗑️ **MASTER PERMANENT ACCOUNT DELETION (Highest Priority)**:
  - Accessible via Settings: **"Permanently Delete My Account"**.
  - Re-authenticates with OTP and requires exact confirmation phrase: `DELETE MY ACCOUNT PERMANENTLY`.
  - Atomically hard-deletes user record, cascades through profile, sessions, friend relationships, group memberships, call logs, and messages.
  - Deletes physical media files from disk/S3 and purges Redis cache keys.
  - Zero PII retained; anonymous audit record stores only execution counters.
  - **Operator cannot recover data.**

---

## 🛠️ Technology Stack

| Layer                 | Technologies                                                  |
| --------------------- | ------------------------------------------------------------- |
| **Mobile App**        | React Native, Expo SDK 52, Expo Router, TypeScript            |
| **Web App**           | React 18, Vite, TailwindCSS, Lucide Icons, TypeScript         |
| **Backend**           | Node.js, Express.js, Socket.IO, Prisma ORM, Argon2id, Zod     |
| **Database**          | PostgreSQL 16 (with UUIDs, cascades, compound unique indexes) |
| **Caching & PubSub**  | Redis 7 (with graceful in-memory fallback)                    |
| **Real-Time & Audio** | Socket.IO, WebRTC (STUN / Coturn TURN server)                 |
| **Monorepo Tooling**  | pnpm workspaces, Turborepo, Vitest                            |

---

## 📁 Monorepo Folder Structure

```
messenger/
├── apps/
│   ├── web/                     # React 18 / Vite 3-column desktop & web client
│   │   ├── src/
│   │   │   ├── components/      # ChatList, ChatWindow, FriendsModal, AudioCallModal, SettingsModal
│   │   │   ├── context/         # AuthContext, SocketContext
│   │   │   └── App.tsx
│   │   ├── package.json
│   │   └── vite.config.ts
│   └── mobile/                  # React Native / Expo cross-platform mobile client
│       ├── app/
│       │   ├── (auth)/          # login.tsx, otp.tsx
│       │   ├── (tabs)/          # index.tsx (Chats), friends.tsx, archived.tsx, settings.tsx
│       │   ├── chat/[id].tsx    # Chat Room
│       │   ├── call/[id].tsx    # WebRTC Audio Call Screen
│       │   └── group/new.tsx    # New Group Modal
│       ├── app.json
│       └── package.json
├── backend/                     # Node.js / Express / Socket.IO API
│   ├── src/
│   │   ├── config/              # Validated environment configuration (env.ts)
│   │   ├── database/            # Prisma client singleton
│   │   ├── middleware/          # Auth, Validation, Rate-Limiting, Error Handling
│   │   ├── modules/
│   │   │   ├── auth/            # Phone OTP authentication & JWT token rotation
│   │   │   ├── users/           # User profile & user search
│   │   │   ├── friends/         # 100-friend limit atomic transaction engine
│   │   │   ├── conversations/   # 1-on-1 private chat with friend validation
│   │   │   ├── messages/        # Real-time messages, edits, deletes, receipts
│   │   │   ├── groups/          # Group chat management (friends-only membership)
│   │   │   ├── archive/         # Participant-specific archiving
│   │   │   ├── calls/           # WebRTC call history & signaling endpoints
│   │   │   ├── account-deletion/# MASTER PERMANENT ACCOUNT DELETION ORCHESTRATOR
│   │   │   └── media/           # Media upload & validation
│   │   ├── sockets/             # Socket.IO connection handler & WebRTC signaling
│   │   ├── app.ts               # Express app configuration & Swagger documentation
│   │   └── server.ts            # HTTP + Socket.IO server entrypoint
│   ├── prisma/
│   │   ├── schema.prisma        # Complete PostgreSQL relational schema
│   │   └── seed.ts              # Seed script with test users & friendships
│   ├── tests/                   # Automated Vitest integration test suite
│   └── package.json
├── packages/
│   ├── shared/                  # Shared Zod schemas, constants, types (100 limit)
│   └── api-client/              # Universal REST API & Socket.IO client SDK
├── infrastructure/
│   ├── docker/                  # Docker Compose (PostgreSQL, Redis, MinIO, Coturn)
│   └── coturn/                  # Coturn TURN/STUN configuration (RFC 5766)
├── docs/                        # Complete technical documentation suite
├── .env.example
├── pnpm-workspace.yaml
├── turbo.json
└── README.md
```

---

## 🚀 Getting Started

### 1. Prerequisites

- **Node.js**: v18.0.0 or higher (v20+ recommended)
- **pnpm**: v9.0.0 or higher
- **PostgreSQL**: 15+ (or Docker)
- **Redis** _(Optional)_: Redis 7 (includes in-memory fallback for local development)

### 2. Environment Configuration

Copy `.env.example` to `.env`:

```bash
cp .env.example .env
```

Ensure `DATABASE_URL` points to your PostgreSQL instance:

```env
DATABASE_URL=postgresql://messenger:messenger_password@localhost:5432/messenger_db?schema=public
ALLOW_DEV_MOCK_OTP=true
```

### 3. Start Infrastructure (Docker Compose)

```bash
docker compose -f infrastructure/docker/docker-compose.yml up -d
```

_Starts PostgreSQL on port 5432, Redis on 6379, MinIO on 9000/9001, and Coturn on 3478._

### 4. Install Dependencies

```bash
pnpm install
```

### 5. Database Migrations & Seeding

```bash
# Push schema to database
pnpm --filter @messenger/backend db:migrate

# Seed development test data (Alice, Bob, Charlie)
pnpm db:seed
```

### 6. Run the Entire Project

```bash
# Run all services concurrently (backend, web, mobile)
pnpm dev
```

Alternatively, run services individually:

```bash
# Start Backend API & WebSocket Server (Port 4000)
pnpm dev:backend

# Start Web Application (Port 5173)
pnpm dev:web

# Start Mobile Application (Expo Metro on Port 8081)
pnpm dev:mobile
```

---

## 📱 Running on Native Platforms

### Web Browser

Open [http://localhost:5173](http://localhost:5173).

### Android (Expo)

```bash
cd apps/mobile
npx expo run:android
# Or scan the QR code using the Expo Go app on your Android device
```

### iOS (Expo)

```bash
cd apps/mobile
npx expo run:ios
# Requires macOS with Xcode installed, or scan QR code via Expo Go on iOS
```

---

## 🧪 Automated Testing

Execute the automated test suite verifying:

- Mandatory strict 100-friend limit atomic enforcement
- Rejection of messaging between strangers (friendship prerequisite)
- Master Account Deletion cascade and zero-PII audit record
- Participant-specific chat archiving

```bash
pnpm test
```

---

## 📖 In-Depth Documentation

Detailed architectural and operational documentation is available in the [`docs/`](file:///home/moon/Documents/Dev-Projects/zookd/messenger/docs) folder:

- [System Architecture](file:///home/moon/Documents/Dev-Projects/zookd/messenger/docs/architecture/SYSTEM_ARCHITECTURE.md)
- [Database Schema & ERD](file:///home/moon/Documents/Dev-Projects/zookd/messenger/docs/database/DATABASE_SCHEMA.md)
- [Phone OTP Authentication](file:///home/moon/Documents/Dev-Projects/zookd/messenger/docs/authentication/PHONE_OTP_FLOW.md)
- [100-Friend Limit & Relationship Engine](file:///home/moon/Documents/Dev-Projects/zookd/messenger/docs/friend-system/FRIEND_LIMIT_100.md)
- [Real-Time Messaging Pipeline](file:///home/moon/Documents/Dev-Projects/zookd/messenger/docs/messaging/REALTIME_MESSAGING.md)
- [WebRTC Audio Calling](file:///home/moon/Documents/Dev-Projects/zookd/messenger/docs/audio-calling/WEBRTC_AUDIO_CALLING.md)
- [Master Permanent Account Deletion](file:///home/moon/Documents/Dev-Projects/zookd/messenger/docs/account-deletion/MASTER_DELETE_ACCOUNT.md)
- [Security & Threat Model](file:///home/moon/Documents/Dev-Projects/zookd/messenger/docs/security/SECURITY_AND_PRIVACY.md)
- [Deployment Guide](file:///home/moon/Documents/Dev-Projects/zookd/messenger/docs/deployment/DEPLOYMENT_GUIDE.md)
- [Testing Strategy](file:///home/moon/Documents/Dev-Projects/zookd/messenger/docs/testing/TESTING_STRATEGY.md)
- [Implementation Status](file:///home/moon/Documents/Dev-Projects/zookd/messenger/docs/IMPLEMENTATION_STATUS.md)

---

## 🔒 Master Permanent Account Deletion Guarantee

The application operator guarantees that once a user executes **Permanently Delete My Account** with phone OTP re-verification and the exact phrase `DELETE MY ACCOUNT PERMANENTLY`:

1. All database records (profile, friendships, requests, receipts, calls) are hard-deleted via PostgreSQL cascade.
2. Physical avatar and attachment files are unlinked from disk/S3.
3. Active WebSocket connections and Redis presence keys are purged.
4. **No personal data is retained or recoverable.**
