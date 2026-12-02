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
2. **Encrypted Media & Voice Notes**: Files (`<= 50 MB`, `IMAGE`/`VIDEO`/`FILE`/`VOICE`) are encrypted with a random client AES-256-GCM key & IV, uploaded to local disk or S3/MinIO/R2 (`MediaObject`), and their decryption keys travel solely inside E2EE envelopes.
3. **Edit Window (15 min)**: Editing re-encrypts envelopes for encrypted chats and updates `(edited)` state live.
4. **Delete for Me**: Inserts a reference into `message_deleted_for_users`. The message remains visible to other participants but is omitted from queries for the requesting user.
5. **Delete for Everyone**: Allowed within 24 hours of creation. Content is replaced with `"This message was deleted"`, `isDeletedForEveryone` is set to `true`, and associated `EncryptedMessageEnvelope` rows are deleted.

