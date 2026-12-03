# Messaging Architecture & Features

## Supported Messaging Capabilities
- **1-on-1 & Group E2EE**: X3DH + Double Ratchet for 1-on-1 and Sender Keys + pairwise distribution for groups (`<= 200` members, friends-only).
- **Friend-First Gate**: Private conversations and messages require an accepted bidirectional `Friendship` (`MAX_FRIENDS_LIMIT = 100`).
- **Idempotency**: Every message carries a `clientGeneratedId` checked before insert so Socket.IO/HTTP retries never duplicate messages.
- **Delivery, Read Receipts & Live Presence**: Real-time `SENT` (single grey tick), `DELIVERED` (double grey ticks via `message:delivered`), and `READ` (double blue ticks via `message:read`) statuses + per-participant `unreadCount` cleared automatically when opening or viewing an active chat, alongside live `user:online` / `user:offline` presence updates.
- **Rich Actions**:
  - **Reply** (`replyToId` with decrypted quote preview)
  - **Forward** (`forwardedFromId` re-encrypted for the target conversation, or preserving `plainAttachment` when peer lacks device keys)
  - **Edit** (`PATCH /api/v1/messages/:id` — **text-only messages** without attachments within 15 minutes; hover edit icon hides automatically once expired, backend broadcasts per-recipient E2EE `MESSAGE_EDITED` envelopes, and Web/Mobile decrypted caches key entries by `updatedAt` so edits appear immediately)
  - **Delete** (Single **Delete** `Trash2` action opening a unified **"Delete message?"** dialog offering **Delete for me** via `MessageDeletedForUser` and **Delete for everyone** within 24 hours, removing the legacy standalone `Hide` button)
  - **Reactions** (`POST /api/v1/messages/:id/reactions`, live `message:reaction` broadcast)
  - **Pin / Unpin** (`POST /api/v1/messages/:id/pin`, live `message:pinned` broadcast + top chat banner)
  - **Star / Unstar** (`POST /api/v1/messages/:id/star`)
  - **In-Chat Search & Non-Blocking Error Toasts**: Performed client-side over decrypted message payloads (`ChatWindow.tsx`) so the server never indexes plaintext, with inline error banners/toasts and automatic composer state reset on chat switches.
  - **Mobile Real-Time Sync**: `apps/mobile/app/chat/[id].tsx` handles live `message:new`, `message:edited`, `message:deleted`, delivery/read markers, and `(edited)` indicators.
  - **Offline Push Alerts**: `QueueService` dispatches wake-up alerts without message plaintext or attachment contents.
