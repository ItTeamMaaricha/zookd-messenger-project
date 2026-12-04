# Real-Time Messaging, E2EE & Idempotency Pipeline

> See also [`docs/messaging.md`](../messaging.md), [`docs/security/e2ee.md`](../security/e2ee.md), [`docs/media-sharing.md`](../media-sharing.md), and [`docs/voice-messages.md`](../voice-messages.md).

## Message & E2EE Lifecycle
Messages are encrypted client-side into per-recipient device envelopes (`EncryptedMessageEnvelope`), persisted server-blind in PostgreSQL (`[Encrypted Message]` fallback content when encrypted), and broadcast via Socket.IO rooms (with optional `@socket.io/redis-adapter` across nodes). Each user receives only the envelopes addressed to them (`recipientUserId = currentUserId`).

```mermaid
sequenceDiagram
    actor Sender as Sender Client (E2EE Manager)
    participant Socket as Socket.IO Server
    participant Service as Messages Service
    participant DB as PostgreSQL
    actor Recipient as Recipient Client (E2EE Manager)

    Sender->>Sender: Encrypt plaintext (Double Ratchet / Sender Key)
    Sender->>Socket: emit('message:send', { conversationId, isEncrypted: true, envelopes, clientGeneratedId })
    Socket->>Service: Authenticate user & verify conversation participant
    Service->>DB: Check active friendship (for private conversations)
    Service->>DB: Idempotency check on clientGeneratedId
    Service->>DB: INSERT message ('[Encrypted Message]') + EncryptedMessageEnvelope[] + SENT receipt
    Service-->>Socket: Message persisted (filtered per recipient)
    Socket->>Sender: ACK with saved Message object
    Socket->>Recipient: emit('message:new', Message with recipient envelopes)
    Recipient->>Recipient: Decrypt envelope locally -> plaintext UI

    Recipient->>Socket: emit('message:delivered', { messageId, conversationId })
    Socket->>DB: UPSERT receipt (status: DELIVERED)
    Socket->>Sender: emit('message:delivered', { messageId, timestamp })

    Recipient->>Socket: emit('message:read', { messageId, conversationId })
    Socket->>DB: UPSERT receipt (status: READ) & update lastReadMessageId
    Socket->>Sender: emit('message:read', { messageId, timestamp })
```

## Idempotency
Clients generate a client UUID (`clientGeneratedId`) before transmission. If a mobile or web client loses network connectivity and reconnects, duplicate socket deliveries are ignored because the backend performs a compound lookup on `(conversationId, clientGeneratedId)` before creating a new message.

## Rich Interactions, Media & Deletion Semantics
1. **Emoji Reactions, Pinning, Starring & Forwarding**:
   - `MESSAGE_REACTION` toggles `MessageReaction` rows and broadcasts updates live.
   - `MESSAGE_PINNED` updates `Conversation.pinnedMessageId` for all participants.
   - `MESSAGE_STARRED` manages personal `MessageStar` bookmarks and notifies the user's devices.
   - Messages can be forwarded across friend/group chats (`forwardedFromId`) and filtered via in-chat search (`q` query / local decrypted filter).
2. **Media, Documents & Voice Notes**: Files (`<= 50 MB`, `IMAGE`/`VIDEO`/`FILE`/`VOICE`) are encrypted with a random client AES-256-GCM key & IV when recipient E2EE device keys are registered (with unencrypted fallback upload when the peer has no active E2EE device yet), stored on local disk or S3/MinIO/R2 (`MediaObject`), and rendered inline as image/video/audio players or structured document cards on Web and Mobile. While uploading media, senders emit live `typing:start` activity heartbeats (`sending video...`, `sending audio...`, `sending photo...`, `sending file...`) and `MessengerSocketManager.connect()` deduplicates concurrent connections + re-joins active conversation rooms on reconnect.
3. **Edit Window (15 min, Text-Only) & Real-Time E2EE Broadcast**:
   - Editing is restricted strictly to `TEXT` messages without attachments; media, document, voice, and system messages are rejected with `Only text messages can be edited`.
   - Web hover actions automatically hide the **Edit** icon once 15 minutes elapse, preserve drafts on transient network failures, and surface errors inline without browser `alert()` popups.
   - `MessagesController.broadcastPerUserMessage()` delivers per-recipient `EncryptedMessageEnvelope`s for `MESSAGE_EDITED` (matching `MESSAGE_NEW`), and Web/Mobile decrypted caches key payloads by `${msg.id}@${msg.updatedAt}` so recipients decrypt edits immediately in real time.
4. **Unified Delete Action (Delete for Me / Delete for Everyone)**:
   - Web consolidates deletion into a single **Delete** (`Trash2`) icon opening a **"Delete message?"** dialog (no separate `Hide` button):
     - **Delete for me**: Inserts a record into `message_deleted_for_users` so the message is removed only from the requesting user's view.
     - **Delete for everyone** (available within 24 hours for your own messages): Replaces content with `"This message was deleted"`, sets `isDeletedForEveryone: true`, clears attachments and `EncryptedMessageEnvelope` rows, and broadcasts `message:deleted` to both Web and Mobile.

