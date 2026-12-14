# Zookd Messenger — Performance & Latency Speed Report

**Date:** December 10, 2026  
**Scope:** Hosted Backend (`Render` + `Neon PostgreSQL`), REST API, Socket.IO, and Web/Mobile Client Data Fetching

---

## Executive Summary

End-to-end latency on the hosted deployment (`Render Free` + `Neon Free`) is primarily caused by **remote network round-trip latency between Render and Neon** being multiplied by **sequential / N+1 Prisma database queries** and **un-debounced client list refetches**.

When running locally against `localhost:5433`, each PostgreSQL query takes `< 2ms`, masking sequential query chains. Over the internet between Render (`Ohio` in [`render.yaml`](../render.yaml)) and Neon Serverless PostgreSQL, each sequential query pays a **50–200ms+ network round-trip**, turning a 10-query endpoint into a **1.5–4.0 second** operation.

---

## 1. Infrastructure & Free-Tier Bottlenecks

| Component | Current Setup | Impact on Speed |
| :--- | :--- | :--- |
| **Backend Compute** | Render Free Web Service (`0.1` shared vCPU, `512 MB` RAM, [`render.yaml`](../render.yaml)) | Spins down after 15 min of inactivity (**30–60s cold start**). Shared vCPU slows Argon2 hashing, TLS handshakes, and large Prisma JSON serialization. |
| **Database** | Neon.tech Free Serverless PostgreSQL 16 | Auto-suspends compute after ~5 min of inactivity (**1–3s wake-up**). Every SQL query travels over the network from Render to Neon. |
| **Region Latency** | Render `ohio` ↔ Neon region ↔ Client (e.g., India `+05:30`) | Cross-region hops add ~50–250ms per sequential DB round-trip and ~200–350ms client-to-API RTT. |
| **Cache / Adapter** | `REDIS_ENABLED=false` (in-memory fallback) | No shared query/session cache; auth & presence checks hit PostgreSQL directly on every request. |

---

## 2. Code-Level Database & API Bottlenecks

### 2.1 Auth Middleware DB Hit on Every Request (High Frequency)
- **Location:** [`backend/src/middleware/auth.middleware.ts`](../backend/src/middleware/auth.middleware.ts#L48-L70)
- **Behavior:** `requireAuth` executes `prisma.user.findUnique(...)` on **every single authenticated HTTP request** to verify the user exists, is not suspended, and has an active subscription.
- **Impact:** Adds **+1 mandatory DB round-trip** to every message send, fetch, reaction, media upload, and conversation list call.

### 2.2 N+1 Sequential Queries in `GET /api/v1/conversations` (Critical)
- **Location:** [`backend/src/modules/conversations/conversations.service.ts`](../backend/src/modules/conversations/conversations.service.ts#L55-L84)
- **Behavior:** After fetching `conversationParticipant` (with nested participants, profiles, last message, and envelopes) and `friendship`, `getConversations()` runs a `for (const p of participants)` loop executing **1–2 sequential `await` queries per conversation**:
  1. `await prisma.message.findUnique({ where: { id: p.lastReadMessageId } })`
  2. `await prisma.message.count({ where: { conversationId: conv.id, ... } })`
- **Impact:** For a user with **10 conversations**, a single `GET /conversations` request fires **~22 sequential DB queries**. At 100ms RTT per query, this single endpoint takes **2+ seconds**.

### 2.3 Sequential Pre-Checks in `sendMessage()` (High Impact)
- **Location:** [`backend/src/modules/messages/messages.service.ts`](../backend/src/modules/messages/messages.service.ts#L92-L152)
- **Behavior:** Before inserting the message inside `prisma.$transaction`, `sendMessage()` runs **4–5 sequential queries** one after another:
  1. `requireAuth` → `user.findUnique`
  2. `conversationParticipant.findUnique` (including nested `user.profile` & `conversation.participants`)
  3. `friendship.findFirst`
  4. `blockedUser.findFirst`
  5. `message.findFirst` (idempotency check using full 7-relation `messageInclude`)
  6. `prisma.$transaction` (`message.create` + `conversation.update`)
- **Impact:** **6+ sequential DB round-trips** per message sent (~700ms–1.5s+ on remote Neon).

### 2.4 Over-Fetching Relations in `messageInclude`
- **Location:** [`backend/src/modules/messages/messages.service.ts`](../backend/src/modules/messages/messages.service.ts#L12-L24)
- **Behavior:** `getMessages()` and `sendMessage()` include 7 relations (`sender.profile`, `replyTo.sender.profile`, `attachments`, `receipts`, `reactions`, `starredBy`, and **all** `envelopes` across all recipients and devices).
- **Impact:** Larger SQL joins and bigger JSON payloads over the wire, especially in group chats with multiple E2EE devices per member.

### 2.5 Duplicate Client `loadConversations()` Refetches
- **Location:** [`apps/web/src/App.tsx`](../apps/web/src/App.tsx) (`loadConversations()` called across ~10 handlers/effects)
- **Behavior:** Multiple socket events (`message:new`, `message:edited`, `message:deleted`, `message:read`) and user actions call `loadConversations()` directly without debouncing.
- **Impact:** Observed in backend logs firing **`GET /api/v1/conversations?archived=false` up to 5 times within the same second**, multiplying the N+1 DB load by 5x.

---

## 3. Recommended Optimizations (Prioritized)

### Priority 1 — Quick Wins (Implemented)
1. **Eliminated N+1 in `getConversations()`:**
   - Replaced the `for` loop of `findUnique` + `count` with batched `lastReadMessageId` lookup + **1 single `GROUP BY` SQL query** via `prisma.$queryRaw` to compute unread counts for all conversations at once (`conversations.service.ts`).
2. **Parallelized `sendMessage()` Pre-Checks & Skipped Redundant Plaintext Broadcast Queries:**
   - Executed idempotency check (selecting only `id`), `blockedUser.findFirst`, and `friendship.findFirst` concurrently with `Promise.all(...)` (`messages.service.ts`), and bypassed the 7-relation reload in `MessagesController.broadcastPerUserMessage` for unencrypted messages.
3. **Short-TTL In-Memory Auth Cache in `requireAuth`:**
   - Cached user verification metadata per `userId` in memory for **20 seconds** (`authUserCache` bounded to 5,000 entries) with explicit `invalidateAuthUserCache(userId)` invalidation on admin suspension, permanent deletion, or subscription status transitions (`auth.middleware.ts`).
4. **Coalesced & Debounced `loadConversations()` on Web & Mobile + Optimistic Updates:**
   - Added in-flight promise deduplication and `250ms` trailing debounce in [`apps/web/src/App.tsx`](../apps/web/src/App.tsx) and [`apps/mobile/app/(tabs)/index.tsx`](../apps/mobile/app/(tabs)/index.tsx), plus instant optimistic `lastMessage` / `unreadCount` updates on `message:new`.

### Priority 2 — Payload, Compression & Index Slimming (Implemented)
5. **Scoped `envelopes` in `getMessages()` & Added Composite DB Indexes:**
   - Scoped `envelopes: { where: { recipientUserId: userId } }` in `MessagesService.getMessages()` and added `@@index([conversationId, senderId, createdAt])` + `@@index([messageId, recipientUserId])` in [`schema.prisma`](../backend/prisma/schema.prisma).
6. **Gzip Compression, Static Cache Headers & DB Keep-Alive:**
   - Added zero-dependency `zlib` gzip compression for JSON payloads `>= 1 KB`, `maxAge: '7d'` caching on `/uploads`, and `/health?db=1` `SELECT 1` DB keep-alive support in [`app.ts`](../backend/src/app.ts).

### Priority 3 — Boot, Query Slimming, Socket Cache & Frontend Bundle Optimization (Implemented)
7. **Eliminated Blocking Runtime Schema Push & Boot Seeding:**
   - Gated runtime `npx prisma db push --skip-generate` behind `SKIP_DB_PUSH_ON_BOOT` in [`Dockerfile`](../Dockerfile) (`SKIP_DB_PUSH_ON_BOOT=true` in [`render.yaml`](../render.yaml), since Render Free does not support `preDeployCommand` — schema pushes run manually via `prisma db push` on schema changes or by toggling `SKIP_DB_PUSH_ON_BOOT=false` for one deploy), and bound `server.listen()` immediately in [`backend/src/server.ts`](../backend/src/server.ts) before running background schema/seed checks with a single-query fast-path skip in [`seed.service.ts`](../backend/src/services/seed.service.ts).
8. **Collapsed `getConversations()` Waterfall & Eliminated Full `User` Over-Fetching:**
   - Executed `friendship`, `friendRequest`, and `blockedUser` lookups in parallel with `conversationParticipant.findMany`, pushed `lastReadMessageId` timestamp resolution into PostgreSQL via `LEFT JOIN` inside `$queryRaw` (removing the middle DB hop), and replaced `user: { include: { profile: true } }` / `sender: { include: { profile: true } }` / `starredBy: true` with explicit minimal `select` projections in [`conversations.service.ts`](../backend/src/modules/conversations/conversations.service.ts) and [`messages.service.ts`](../backend/src/modules/messages/messages.service.ts).
9. **Shared Socket.IO Auth Cache & Non-Blocking Presence Writes:**
   - Extracted `verifyCachedUserById()` in [`auth.middleware.ts`](../backend/src/middleware/auth.middleware.ts) so Socket.IO reuses the 20s in-memory user verification cache in [`socket.server.ts`](../backend/src/sockets/socket.server.ts), while running `userProfile.updateMany({ isOnline: true })` asynchronously without delaying room joins.
10. **Web Code Splitting & Client Startup Warm-Ups:**
   - Configured Vite `manualChunks` (`react-vendor`, `livekit`, `firebase`, `crypto`, `socket`, `icons`) in [`apps/web/vite.config.ts`](../apps/web/vite.config.ts) and lazy-loaded `FriendsModal`, `NewGroupModal`, `SettingsModal`, `AudioCallModal`, `ContactProfileModal`, and `MediaViewerModal` in [`App.tsx`](../apps/web/src/App.tsx) and [`ChatWindow.tsx`](../apps/web/src/components/chat/ChatWindow.tsx).
   - Unblocked initial render from cached user state in [`apps/mobile/app/_layout.tsx`](../apps/mobile/app/_layout.tsx), removed blocking duplicate `refreshUser()` calls after login/signup in [`AuthContext.tsx`](../apps/web/src/context/AuthContext.tsx), and added fire-and-forget `/health` pre-warming on unauthenticated app launch.

### Priority 4 — Infrastructure & Hosting Recommendations
11. **Co-Locate Render, Neon (`-pooler`) & Neon Object Storage (`ap-southeast-1`):**
   - [`neon.ts`](../neon.ts) and [`render.yaml`](../render.yaml) are configured for `ap-southeast-1` / `region: singapore` with `healthCheckPath: /health`, `KEEP_ALIVE_ENABLED=true`, Neon Postgres (`DATABASE_URL` pooled + `DATABASE_URL_UNPOOLED` `directUrl`), and Neon Object Storage (`STORAGE_DRIVER=neon`, `uploads` bucket) so media skips ephemeral Render disk. Pair with an external cron monitor (`cron-job.org` → `/health?db=1` every 4 minutes) to recover from platform restarts.
12. **Eliminate Network DB Latency Permanently:**
   - For sub-20ms API responses with zero cold starts, deploy backend + PostgreSQL + Redis together on a single regional VPS (`docker-compose.prod.yml`) where PostgreSQL runs on `localhost` (`< 1ms` DB RTT).
