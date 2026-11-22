# Messenger System Architecture

## Overview
Messenger is a high-concurrency, cross-platform private communication platform engineered for Android, iOS, and Web browsers. It integrates strict privacy controls, a mandatory maximum 100-friend network ceiling, WebRTC peer-to-peer audio communication, and an irreversible Master Account Deletion pipeline that guarantees zero recoverable personal data.

```mermaid
flowchart TD
    subgraph Clients["Client Ecosystem"]
        Android["Android App (Expo / React Native)"]
        iOS["iOS App (Expo / React Native)"]
        Web["Web Application (Vite / React)"]
    end

    subgraph Gateway["Load Balancers & Network"]
        ReverseProxy["Reverse Proxy / Nginx / ALB"]
        STUNTURN["Coturn STUN / TURN Server (RFC 5766)"]
    end

    subgraph Backend["Core Backend Services"]
        Express["Express.js REST API (Port 4000)"]
        SocketIO["Socket.IO Real-Time Cluster"]
        AuthModule["Auth & OTP Engine"]
        FriendModule["Friend & Limit Manager (Max 100)"]
        MessageModule["Message & Idempotency Pipeline"]
        CallModule["WebRTC Signaling Hub"]
        DeletionWorker["Master Account Deletion Orchestrator"]
    end

    subgraph Persistence["Storage & State Tier"]
        Postgres[(PostgreSQL 16 Database)]
        Redis[(Redis 7 Presence & Caching)]
        ObjectStorage[(MinIO / S3 Media Storage)]
    end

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
    DeletionWorker --> Redis

    SocketIO --> Redis
    MessageModule --> ObjectStorage
```

## Monorepo Architecture

The repository is configured as a high-performance monorepo using **pnpm workspaces** and **Turborepo**:

```
messenger/
├── apps/
│   ├── web/               # Desktop & Mobile Web (React 18, Vite, TailwindCSS)
│   └── mobile/            # iOS & Android Native (Expo SDK 52, Expo Router)
├── backend/               # Node.js, Express, Prisma ORM, Socket.IO, Argon2
├── packages/
│   ├── shared/            # Cross-platform types, Zod schemas, constants (100-friend limit)
│   └── api-client/        # Type-safe Axios REST SDK & Socket.IO client
├── infrastructure/        # Docker Compose (Postgres 16, Redis 7, MinIO, Coturn)
└── docs/                  # In-depth architectural & operational documentation
```

### Dependency Inversion & Shared Logic
1. **Shared Contracts (`@messenger/shared`)**: Single source of truth for Zod validation schemas, business constraints (`MAX_FRIENDS_LIMIT = 100`), call statuses, and socket event names.
2. **Universal API Client (`@messenger/api-client`)**: Centralized HTTP client managing automatic JWT access token refresh rotation, request signing, and unified Socket.IO connection event routing across mobile and web.

