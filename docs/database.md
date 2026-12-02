# Database Architecture & Prisma Schema

PostgreSQL 16 + Prisma ORM (`backend/prisma/schema.prisma`) uses non-destructive schema extensions preserving all existing user, friendship, group, archive, and account-deletion data.

## Core & Extended Models
- **Identity & Devices**: `User`, `UserProfile`, `UserSession`, `OtpVerification`, `UserDevice`, `OneTimePreKey`
- **Social Graph**: `Friendship` (bidirectional, atomic 100-friend cap), `FriendRequest`, `BlockedUser`
- **Messaging & E2EE**: `Conversation`, `ConversationParticipant`, `Message` (`isEncrypted`, `senderDeviceId`, `isPinned`, `forwardedFromId`), `EncryptedMessageEnvelope` (per-recipient device ciphertext + X3DH/ratchet/sender-key metadata), `MessageAttachment`, `MessageReceipt`, `MessageReaction`, `MessageStar`, `MessageDeletedForUser`
- **Media Lifecycle**: `MediaObject` (`storageDriver`, `storageKey`, `isEncrypted`, `ciphertextSha256`, `retentionUntil`)
- **Calling**: `CallRecord`, `CallSession` (`P2P` | `SFU_GROUP`), `CallParticipant`, `CallInvitation`, `CallEvent`
- **Notifications & Compliance**: `PushToken`, `AccountDeletionAudit` (zero-PII purge summary)

## Schema Sync & Migrations
- Development schema sync: `pnpm --filter @messenger/backend exec prisma db push`
- Migration creation (production): `pnpm --filter @messenger/backend db:migrate`
- Seeding: `pnpm db:seed` (plus idempotent `seedDemoAccounts()` on boot)
