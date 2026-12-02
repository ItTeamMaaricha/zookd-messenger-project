# Zookd Messenger System Architecture

## Overview
**Zookd Messenger** is a high-concurrency, cross-platform private communication platform engineered for Android, iOS, and Web browsers with a unified WhatsApp-inspired dark UI (`#111b21` background, `#00a884` teal-green primary). It integrates strict privacy controls, a mandatory maximum 100-friend network ceiling, WebRTC peer-to-peer audio communication, unified Password + Google Firebase Phone Auth, and an irreversible Master Account Deletion pipeline that guarantees zero recoverable personal data.

*(Excluded by design: Stories/Status and Video Calling).*

```mermaid
flowchart TD
    subgraph Clients["Client Ecosystem (WhatsApp UI + Centralized BrandLogo)"]
        Android["Android App (Expo SDK 52 / React Native + 10.0.2.2 host map)"]
        iOS["iOS App (Expo SDK 52 / React Native)"]
        Web["Web Application (React 18 / Vite / Tailwind / Standalone Vercel-ready)"]
    end

    subgraph Gateway["Network, Auth & Media Relays"]
        ReverseProxy["HTTPS / WSS Gateway (Render / Nginx / Cloudflare)"]
        Firebase["Google Firebase Phone Auth (10,000 free SMS/mo)"]
        STUNTURN["Google STUN / Coturn TURN Server (RFC 5766)"]
    end

    subgraph Backend["Core Backend Services (Express + Socket.IO Port 4000)"]
        Express["Express REST API + ANSI Request Logger"]
        SocketIO["Socket.IO Real-Time Cluster + Event Logger"]
        AuthModule["Unified Auth (Password, OTP, Firebase, Demo Seeder)"]
        FriendModule["Friend & Limit Manager (Max 100 Atomic)"]
        MessageModule["Message, Typing Status & Idempotency Pipeline"]
        CallModule["WebRTC Audio Signaling Hub"]
        DeletionWorker["Master Account Deletion Orchestrator"]
    end

    subgraph Persistence["Storage & State Tier"]
        Postgres[(PostgreSQL 16: Neon.tech / Local Port 5433)]
        Cache["Redis 7 or Built-In In-Memory Fallback (REDIS_ENABLED=false)"]
        ObjectStorage[(Local Disk / MinIO / S3 Media Storage)]
    end

    Android --> Firebase
    Web --> Firebase
    Android --> ReverseProxy
    iOS --> ReverseProxy
    Web --> ReverseProxy

    Android <--> STUNTURN
    iOS <--> STUNTURN
    Web <--> STUNTURN

    ReverseProxy --> Express
    ReverseProxy --> SocketIO

    Express --> AuthModule
    Express --> FriendModule
    Express --> MessageModule
    Express --> CallModule
    Express --> DeletionWorker

    SocketIO --> MessageModule
    SocketIO --> CallModule

    AuthModule --> Postgres
    FriendModule --> Postgres
    MessageModule --> Postgres
    CallModule --> Postgres
    DeletionWorker --> Postgres
    DeletionWorker --> ObjectStorage
    DeletionWorker --> Cache

    SocketIO --> Cache
    MessageModule --> ObjectStorage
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
│   ├── web/                   # Desktop & Mobile Web (React 18, Vite, TailwindCSS)
│   │                          # Includes self-contained src/shared & src/api-client for Vercel
│   └── mobile/                # iOS & Android Native (Expo SDK 52, Expo Router, metro.config.js)
├── backend/                   # Node.js, Express, Prisma ORM, Socket.IO, Argon2id, Zod
├── packages/
│   ├── shared/                # Cross-platform types, Zod schemas, constants (MAX_FRIENDS_LIMIT = 100, BRAND_CONFIG)
│   └── api-client/            # Type-safe Axios REST SDK (with error unwrapping) & Socket.IO client
├── scripts/                   # dev.sh, ensure-db.sh (auto Postgres on 5433), generate_user_guide_pdf.py
├── infrastructure/            # Docker Compose + local Postgres data directory (port 5433) + Coturn
└── docs/                      # Technical architecture, auth, deployment, testing & user guide docs
```

### Dependency Inversion, Shared Logic & Standalone Web Sync
1. **Shared Contracts (`@messenger/shared`)**: Single source of truth for Zod validation schemas, `BRAND_CONFIG` (`packages/shared/src/constants/brand.ts`), business constraints (`MAX_FRIENDS_LIMIT = 100`, `ACCOUNT_DELETION_CONFIRM_PHRASE`), call statuses, and socket event names.
2. **Universal API Client (`@messenger/api-client`)**: Centralized Axios HTTP client managing automatic JWT access token refresh rotation, error message extraction (`extractError`), and unified Socket.IO connection event routing across mobile and web.
3. **Standalone Vercel Web Packaging**: Because Vercel deploys `apps/web` independently from `ItTeamMaaricha/zookd-messenger-web`, `apps/web/vite.config.ts` aliases `@messenger/shared` $\rightarrow$ `./src/shared` and `@messenger/api-client` $\rightarrow$ `./src/api-client`. Changes to shared monorepo contracts must always be synced to those directories.
4. **Centralized Branding (`BrandLogo`)**: Both Web (`apps/web/src/components/brand/BrandLogo.tsx`) and Mobile (`apps/mobile/components/BrandLogo.tsx`) render from `BRAND_CONFIG`, allowing global rebranding (name, tagline, SVG, palette) from one config.
