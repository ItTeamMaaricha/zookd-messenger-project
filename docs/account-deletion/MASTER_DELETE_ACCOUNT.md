# Master Permanent Account Deletion Architecture

## Core Requirement & Zero-PII Policy
The **Permanently Delete My Account** feature is an irreversible data destruction pipeline. When executed, all personal data across PostgreSQL, physical disk / S3 / MinIO / R2 storage, Redis/in-memory cache, and active WebSocket sessions is permanently expunged. **The application operator cannot recover the user's data under any circumstances.**

```mermaid
flowchart TD
    User["User in Settings clicks 'Permanently Delete My Account'"] --> WarningModal["Modal displays irreversible destruction warning"]
    WarningModal --> ReqOTP["POST /api/v1/account-deletion/request (Dispatches SMS OTP)"]
    ReqOTP --> EnterDetails["User enters 6-digit OTP & exact confirmation phrase:\n'DELETE MY ACCOUNT PERMANENTLY'"]
    EnterDetails --> ConfirmEndpoint["POST /api/v1/account-deletion/confirm"]

    subgraph Pipeline["Atomic Destruction Pipeline"]
        VerifyAuth["1. Verify OTP & Confirmation Phrase"]
        CollectMedia["2. Identify all owned MediaObject blobs & URLs (avatar, voice notes, encrypted attachments)"]
        DiskPurge["3. Storage Service: Hard-delete physical files from Disk / S3 / MinIO / R2"]
        GroupAdmin["4. Transfer Group Admin role or delete empty groups"]
        PrivatePurge["5. Delete 1-on-1 private conversations & messages"]
        DBTransaction["6. PostgreSQL Transaction: Hard-delete User Record (Cascades to profile, UserDevice, OneTimePreKey, EncryptedMessageEnvelope, reactions, stars, friendships, receipts, CallSession/CallRecord, push tokens)"]
        CachePurge["7. Purge Redis presence, cache keys, and session tokens"]
        SocketEvict["8. SocketServer.evictUser(userId): emit 'account:deleted' & disconnect sockets immediately"]
        AnonymousAudit["9. Insert zero-PII audit record (Job ID, timestamps, counts only)"]
    end

    ConfirmEndpoint --> VerifyAuth
    VerifyAuth --> CollectMedia
    CollectMedia --> DiskPurge
    DiskPurge --> GroupAdmin
    GroupAdmin --> PrivatePurge
    PrivatePurge --> DBTransaction
    DBTransaction --> CachePurge
    CachePurge --> SocketEvict
    SocketEvict --> AnonymousAudit
    AnonymousAudit --> Terminated["Client cleared to clean state"]
```

## Destroyed Data Artifacts
1. **User Identity & Devices**: Phone number mapping, UUID, sessions, `UserDevice` keys, and `OneTimePreKey` records.
2. **Profile**: Display name, username, bio, avatar image file.
3. **Friendships & Requests**: All accepted friendships and pending requests are removed, instantly restoring friend capacity for former friends.
4. **Messages, Envelopes & Media**: User-authored messages, `EncryptedMessageEnvelope` entries, `MessageReaction`/`MessageStar` rows, receipts, and physical encrypted/plaintext `MediaObject` files (local disk or S3/MinIO/R2) are hard-deleted.
5. **Calls & Notifications**: `CallSession`/`CallParticipant`/`CallInvitation`, `CallRecord` history, and push notification tokens are deleted, and any live sockets are evicted (`account:deleted`).
6. **Anonymous Audit Record**: The only preserved artifact is an anonymous `AccountDeletionAudit` row containing `jobId`, execution timestamp, and aggregate counters (`purgedMessages`, `purgedFiles`). It contains zero phone numbers, names, or usernames.

