# Database Schema & Data Integrity Design

> See [`docs/database.md`](../database.md) for full table-by-table details across all modernized models.

The application uses **PostgreSQL 16** managed through **Prisma ORM** (`backend/prisma/schema.prisma`). The data architecture guarantees relational consistency, ACID transactions for friendship constraints, server-blind E2EE envelope storage, and cascading hard deletion.

## Entity Relationship Diagram (ERD)

```mermaid
erDiagram
    User ||--o| UserProfile : owns
    User ||--o{ UserSession : has
    User ||--o{ UserDevice : registers
    UserDevice ||--o{ OneTimePreKey : stores
    User ||--o{ Friendship : participates
    User ||--o{ FriendRequest : sends_or_receives
    User ||--o{ BlockedUser : blocks_or_blocked
    User ||--o{ ConversationParticipant : joins
    User ||--o{ Message : authors
    User ||--o{ MessageReceipt : acknowledges
    User ||--o{ MessageReaction : reacts
    User ||--o{ MessageStar : stars
    User ||--o{ MediaObject : uploads
    User ||--o{ CallRecord : logs
    User ||--o{ CallParticipant : joins_call
    User ||--o{ PushToken : registers

    Conversation ||--|{ ConversationParticipant : contains
    Conversation ||--o{ Message : hosts
    Conversation ||--o{ GroupMember : administers
    Conversation ||--o{ CallSession : hosts_call
    Message ||--o{ EncryptedMessageEnvelope : seals_for
    Message ||--o{ MessageAttachment : attaches
    Message ||--o{ MessageReceipt : tracks
    Message ||--o{ MessageReaction : collects
    Message ||--o{ MessageStar : bookmarked_by
    Message ||--o{ MessageDeletedForUser : hides_for
    CallSession ||--o{ CallParticipant : includes
    CallSession ||--o{ CallInvitation : invites
    CallSession ||--o{ CallEvent : records
```

## Core Relational Table Groups

### 1. `users`, `user_profiles`, `user_devices` & `one_time_pre_keys`
- `users`: Primary identity keyed by E.164 phone number (`phoneNumber` unique).
- `user_profiles`: Display name, unique `username`, bio, `avatarUrl`, `isOnline`, and privacy settings.
- `user_devices`: Multi-device E2EE identity keys (`identityKeyPublic`, `signingKeyPublic`), signed pre-keys (`signedPreKeyPublic`, `signedPreKeySignature`), active status, and revocation timestamps.
- `one_time_pre_keys`: Replenishable single-use X3DH pre-keys consumed atomically during initial session establishment.

### 2. `friendships` & `friend_requests`
- `friendships`: Bidirectional accepted friend records (`@@unique([userId, friendId])`).
- **Strict 100-Friend Limit**: Atomically verified inside a PostgreSQL transaction before insertion on both users.

### 3. `conversations`, `messages`, `encrypted_message_envelopes` & `media_objects`
- `conversations`: `PRIVATE` vs `GROUP`, plus `pinnedMessageId` for pinned chat highlights.
- `conversation_participants`: Holds participant-specific `isArchived` and `lastReadMessageId` for independent archiving and unread counts.
- `messages`: Server-blind placeholder metadata (`"[Encrypted Message]"` when encrypted), type (`TEXT`, `IMAGE`, `VIDEO`, `FILE`, `AUDIO`, `VOICE`, `SYSTEM`), `isEncrypted`, `forwardedFromId`, and `clientGeneratedId`.
- `encrypted_message_envelopes`: Per-recipient ciphertext packets (`algorithm`, `ciphertext`, `nonce`, `ephemeralPublicKey`, `senderDeviceId`, `recipientDeviceId`, `recipientUserId`).
- `message_reactions` & `message_stars`: Per-user emoji reactions and bookmarks.
- `media_objects`: Tracks local and S3/MinIO/R2 encrypted objects (`objectKey`, `storageDriver`, `sha256`, `isEncrypted`, `sizeBytes`) for cleanup on deletion.
- `messages_deleted_for_users`: Implements "Delete for Me" per participant.

### 4. `call_sessions`, `call_participants`, `call_invitations` & `call_events`
- Tracks both 1-on-1 `P2P` WebRTC calls and `SFU_GROUP` LiveKit calls, live escalation events (`ESCALATED_TO_SFU`), participant mute/join/leave state, and historical `call_records`.

### 5. `account_deletion_audits`
- Contains zero Personally Identifiable Information (PII): retains only random `jobId`, timestamps, completion status, and aggregate purge counters.

