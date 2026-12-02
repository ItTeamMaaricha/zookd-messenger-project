# Zookd Messenger System Architecture

> See also the modernized detailed architecture docs: [`docs/architecture.md`](../architecture.md), [`docs/architecture/technology-decisions.md`](./technology-decisions.md), [`docs/security/e2ee.md`](../security/e2ee.md), and [`docs/TECH_STACK.md`](../TECH_STACK.md).

## Overview
**Zookd Messenger** is a cross-platform private communication platform engineered for Android, iOS, and Web browsers with a unified WhatsApp-inspired dark UI (`#111b21` background, `#00a884` teal-green primary). It integrates server-blind End-to-End Encryption (X3DH + Double Ratchet + Group Sender Keys via `@noble/*`), AES-256-GCM encrypted media & voice notes, strict 100-friend privacy enforcement, 1-on-1 P2P WebRTC + LiveKit SFU group voice communication (with live P2P→SFU escalation), unified Password + Google Firebase Phone Auth, Prometheus metrics/redacted Pino logging, and an irreversible Master Account Deletion pipeline with real-time WebSocket eviction.

*(Excluded by design: Stories/Status and Video Calling).*

```mermaid
flowchart TD
    subgraph Clients["Client Ecosystem (WhatsApp UI + E2EE Managers + BrandLogo)"]
        Android["Android / iOS App (Expo SDK 52 + MobileE2eeManager + SecureStore)"]
        Web["Web Application (React 18 / Vite / Tailwind + WebE2eeManager + livekit-client)"]
    end

    subgraph Gateway["Network, Auth & Media Relays"]
        ReverseProxy["HTTPS / WSS Gateway (Render / Nginx / Cloudflare)"]
        Firebase["Google Firebase Phone Auth (10,000 free SMS/mo)"]
        STUNTURN["Google STUN / Coturn TURN Server (RFC 5766)"]
        LiveKit["LiveKit SFU (Group Audio + ExternalE2EEKeyProvider)"]
    end

    subgraph Backend["Core Backend Services (Express + Socket.IO Port 4000)"]
        Express["Express REST API + Pino Redacted Logger + Prometheus /metrics"]
        SocketIO["Socket.IO Cluster (+ optional @socket.io/redis-adapter + device rooms)"]
        AuthModule["Unified Auth (Password, OTP, Firebase, Demo Seeder)"]
        DeviceModule["E2EE Device Keys & OTPK Engine (/api/v1/devices)"]
        FriendModule["Friend & Limit Manager (Max 100 Atomic)"]
        MessageModule["Server-Blind Envelopes, Reactions, Pin, Star, Forward"]
        MediaModule["Encrypted Media Presign & Local/S3 Storage (<= 50 MB)"]
        CallModule["P2P WebRTC Signaling & LiveKit SFU Escalation Hub"]
        DeletionWorker["Master Account Deletion Orchestrator + evictUser"]
    end

    subgraph Persistence["Storage & State Tier"]
        Postgres[(PostgreSQL 16: Neon.tech / Local Port 5433)]
        Cache["Redis 7 + BullMQ / In-Memory Fallback (REDIS_ENABLED=false)"]
        ObjectStorage[(Local Disk / MinIO / S3 / R2 Object Storage)]
    end

    Android --> Firebase
    Web --> Firebase
    Android --> ReverseProxy
    Web --> ReverseProxy

    Android <--> STUNTURN
    Web <--> STUNTURN
    Web <--> LiveKit

    ReverseProxy --> Express
    ReverseProxy --> SocketIO

    Express --> AuthModule
    Express --> DeviceModule
    Express --> FriendModule
    Express --> MessageModule
    Express --> MediaModule
    Express --> CallModule
    Express --> DeletionWorker

    SocketIO --> MessageModule
    SocketIO --> CallModule

    AuthModule --> Postgres
    DeviceModule --> Postgres
    FriendModule --> Postgres
    MessageModule --> Postgres
    CallModule --> Postgres
    DeletionWorker --> Postgres
    DeletionWorker --> ObjectStorage
    DeletionWorker --> Cache
    DeletionWorker --> SocketIO

    SocketIO --> Cache
    MediaModule --> Postgres
    MediaModule --> ObjectStorage
```

---

## Monorepo & Client Repository Architecture

The repository is configured as a monorepo using **pnpm 12 workspaces** and **Turborepo**, with standalone synced client repositories for Web (`zookd-messenger-web`) and Mobile (`zookd-messenger-mobile`):

```
messenger/
├── AGENTS.md                  # Master project instructions & rules for AI assistants
├── Dockerfile                 # Multi-stage Docker build from monorepo root (Render deploy)
├── render.yaml                # Render Web Service blueprint
├── apps/
│   ├── web/                   # Desktop & Mobile Web (React 18, Vite, TailwindCSS, WebE2eeManager, livekit-client)
│   │                          # Includes self-contained src/shared & src/api-client for Vercel
│   └── mobile/                # iOS & Android Native (Expo SDK 52, Expo Router, MobileE2eeManager, metro.config.js)
├── backend/                   # Node.js, Express, Prisma ORM, Socket.IO, BullMQ, Pino/Prometheus, LiveKit SDK
├── packages/
│   ├── shared/                # Cross-platform types, Zod schemas, E2EE `@noble/*` crypto, constants (BRAND_CONFIG)
│   └── api-client/            # Type-safe Axios REST SDK (with error unwrapping) & Socket.IO client
├── scripts/                   # dev.sh / dev.ps1, ensure-db.sh / ensure-db.ps1, generate_user_guide_pdf.py
├── infrastructure/            # Docker Compose + local Postgres (port 5433) + Coturn + LiveKit (`livekit.yaml`)
└── docs/                      # Technical architecture, E2EE, calling, deployment, testing & user guide docs
```

### Dependency Inversion, Shared Logic & Standalone Web Sync
1. **Shared Contracts & E2EE (`@messenger/shared`)**: Single source of truth for Zod validation schemas, `BRAND_CONFIG` (`packages/shared/src/constants/brand.ts`), X3DH + Double Ratchet + Sender Key + AES-GCM primitives (`packages/shared/src/crypto/e2ee.ts`), business constraints (`MAX_FRIENDS_LIMIT = 100`, `ACCOUNT_DELETION_CONFIRM_PHRASE`), call modes/statuses, and socket event names.
2. **Universal API Client (`@messenger/api-client`)**: Centralized Axios HTTP client managing automatic JWT access token refresh rotation, error message extraction (`extractError`), `/devices`, `/calls/group`, `/media/presign-upload` helpers, and unified Socket.IO routing across mobile and web.
3. **Standalone Vercel Web Packaging**: Because Vercel deploys `apps/web` independently from `ItTeamMaaricha/zookd-messenger-web`, `apps/web/vite.config.ts` aliases `@messenger/shared` -> `./src/shared` and `@messenger/api-client` -> `./src/api-client`. Changes to shared monorepo contracts must always be synced to those directories.
4. **Centralized Branding (`BrandLogo`)**: Both Web (`apps/web/src/components/brand/BrandLogo.tsx`) and Mobile (`apps/mobile/components/BrandLogo.tsx`) render from `BRAND_CONFIG`, allowing global rebranding (name, tagline, SVG, palette) from one config.
