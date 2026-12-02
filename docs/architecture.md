# Zookd Messenger — Target System Architecture

This document describes the **actual implemented architecture** of Zookd Messenger across clients, backend modular monolith, real-time layer, E2EE cryptography, media storage, and WebRTC/LiveKit SFU calling.

```mermaid
flowchart TD
    subgraph Clients["Clients (Shared @messenger/shared & @messenger/api-client)"]
        Web["Web SPA (React 18 + Vite 6 + Tailwind + WebE2eeManager + LiveKit)"]
        Mobile["Mobile App (Expo SDK 52 + RN 0.76.7 + SecureStore + MobileE2eeManager)"]
    end

    subgraph Realtime["Real-Time & Media Plane"]
        Socket["Socket.IO 4.8 + Optional Redis Adapter"]
        STUN["Google STUN / Coturn TURN (RFC 5766)"]
        SFU["LiveKit SFU Server (Group Calls + Encoded Transforms E2EE)"]
    end

    subgraph Backend["Modular Monolith Backend (Express 4 + Node 20 + Pino + Prometheus)"]
        Auth["Auth & Sessions"]
        Users["Users & Push Tokens"]
        Devices["Devices & X3DH PreKey Bundles"]
        Friends["Friends (Atomic 100-Limit)"]
        Msgs["Messages (Server-Blind Envelopes, Reactions, Pin, Star)"]
        Groups["Groups (Friends-Only, Max 200)"]
        Calls["Calls (P2P + SFU Escalation + LiveKit Token Mint)"]
        Media["Media (Local / S3 / MinIO / R2)"]
        Deletion["Master Account Deletion (Zero-PII Purge)"]
    end

    subgraph Infra["Persistence & Jobs"]
        PG[(PostgreSQL 16 + Prisma 5.22)]
        Redis[(Redis 7 Optional / In-Memory Fallback)]
        Queue["BullMQ / Async Queue (Push Wake-Up + Cleanup)"]
        Obj[(Disk ./uploads or S3 / MinIO / R2)]
    end

    Web --> Socket
    Mobile --> Socket
    Web <--> STUN
    Web <--> SFU
    Socket --> Backend
    Web --> Backend
    Mobile --> Backend
    Backend --> PG
    Backend --> Redis
    Backend --> Queue
    Media --> Obj
    Calls --> SFU
```

## Key Architectural Principles
1. **Modular Monolith**: All domains (`auth`, `users`, `devices`, `friends`, `conversations`, `messages`, `groups`, `archive`, `calls`, `media`, `account-deletion`) remain logically isolated inside `backend/src/modules/`.
2. **Server-Blind E2EE**: When `isEncrypted = true`, message plaintext and attachment encryption keys never reach PostgreSQL or logs—only per-device `EncryptedMessageEnvelope` ciphertext rows are persisted.
3. **Graceful `$0` Fallback**: Local dev and single-instance deployments run with `REDIS_ENABLED=false` (in-memory Redis/Queue fallback) and `STORAGE_DRIVER=local`, while production configs unlock Redis Socket.IO scaling, BullMQ queues, S3/R2 presigned storage, Coturn TURN, and LiveKit SFU.
