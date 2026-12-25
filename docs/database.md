# Database Architecture & Prisma Schema

PostgreSQL 16 + Prisma ORM (`backend/prisma/schema.prisma`) uses non-destructive schema extensions preserving all existing user, friendship, group, archive, and account-deletion data.

## Core & Extended Models
- **Identity & Devices**: `User`, `UserProfile`, `UserSession`, `OtpVerification`, `UserDevice`, `OneTimePreKey`
- **Social Graph**: `Friendship` (bidirectional, atomic 100-friend cap), `FriendRequest`, `BlockedUser`
- **Messaging & E2EE**: `Conversation`, `ConversationParticipant`, `Message` (`isEncrypted`, `senderDeviceId`, `isPinned`, `forwardedFromId`), `EncryptedMessageEnvelope` (per-recipient device ciphertext + X3DH/ratchet/sender-key metadata), `MessageAttachment`, `MessageReceipt`, `MessageReaction`, `MessageStar`, `MessageDeletedForUser`
- **Media Lifecycle**: `MediaObject` (`storageDriver`, `storageKey`, `isEncrypted`, `ciphertextSha256`, `retentionUntil`)
- **Calling**: `CallRecord` (`callType`, `clientRequestId`, `acceptedDeviceId`, `expiresAt`), `CallSession` (`P2P` | `SFU_GROUP` | `SFU_DIRECT`, `callType`, `keyEpoch`, `maxParticipants`, `expiresAt`), `CallParticipant` (`role`, `isVideoEnabled`, `REMOVED`), `CallInvitation`, `CallEvent`, `CallKeyEpoch`, `CallKeyEnvelope`, `CallSetting`
- **App Releases (F-Droid OTA)**: `AppRelease` (`platform`, `versionName`, `versionCode`, `storageKey`, `sha256`, `releaseTitle`, `features[]`, `fixes[]`, `releaseNotes`, `isMandatory`, `isPublished`, unique `[platform, versionCode]`)
- **Notifications & Compliance**: `PushToken`, `Notification`, `NotificationPreference`, `NotificationDeliveryLog`, `AccountDeletionAudit` (zero-PII purge summary)

## Schema Sync & Migrations
- Development / Neon sync (when `SKIP_DB_PUSH_ON_BOOT=true` on Render): `pnpm --filter @messenger/backend exec prisma db push --skip-generate`
- Migration creation (production): `pnpm --filter @messenger/backend db:migrate`
- Seeding: `pnpm db:seed` (plus idempotent `seedDemoAccounts()` on boot)
