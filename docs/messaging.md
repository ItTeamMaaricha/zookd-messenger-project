# Messaging Architecture & Features

## Supported Messaging Capabilities
- **1-on-1 & Group E2EE**: X3DH + Double Ratchet for 1-on-1 and Sender Keys + pairwise distribution for groups (`<= 200` members, friends-only).
- **Friend-First Gate**: Private conversations and messages require an accepted bidirectional `Friendship` (`MAX_FRIENDS_LIMIT = 100`).
- **Idempotency**: Every message carries a `clientGeneratedId` checked before insert so Socket.IO/HTTP retries never duplicate messages.
- **Delivery & Read Receipts**: `SENT`, `DELIVERED`, and `READ` statuses + per-participant `unreadCount` calculated in `ConversationsService`.
- **Rich Actions**:
  - **Reply** (`replyToId` with decrypted quote preview)
  - **Forward** (`forwardedFromId` re-encrypted for the target conversation)
  - **Edit** (`PATCH /api/v1/messages/:id` within 15 minutes, updating encrypted envelopes)
  - **Delete** (`Delete for Me` via `MessageDeletedForUser`, `Delete for Everyone` within 24 hours clearing envelopes)
  - **Reactions** (`POST /api/v1/messages/:id/reactions`, live `message:reaction` broadcast)
  - **Pin / Unpin** (`POST /api/v1/messages/:id/pin`, live `message:pinned` broadcast + top chat banner)
  - **Star / Unstar** (`POST /api/v1/messages/:id/star`)
  - **In-Chat Search**: Performed client-side over decrypted message payloads (`ChatWindow.tsx`) so the server never indexes plaintext.
  - **Offline Push Alerts**: `QueueService` dispatches wake-up alerts without message plaintext or attachment contents.
