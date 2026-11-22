# Real-Time Messaging & Idempotency Pipeline

## Message Lifecycle
Messages are persisted in PostgreSQL and broadcast to participants using Socket.IO rooms.

```mermaid
sequenceDiagram
    actor Sender as Sender Client
    participant Socket as Socket.IO Cluster
    participant Service as Messages Service
    participant DB as PostgreSQL
    actor Recipient as Recipient Client

    Sender->>Socket: emit('message:send', { conversationId, content, clientGeneratedId })
    Socket->>Service: Authenticate user & verify conversation participant
    Service->>DB: Check active friendship (for private conversations)
    Service->>DB: Idempotency check on clientGeneratedId
    Service->>DB: INSERT into messages & receipts (status: SENT)
    Service-->>Socket: Message persisted
    Socket->>Sender: ACK with saved Message object
    Socket->>Recipient: emit('message:new', Message)

    Recipient->>Socket: emit('message:delivered', { messageId, conversationId })
    Socket->>DB: UPSERT receipt (status: DELIVERED)
    Socket->>Sender: emit('message:delivered', { messageId, timestamp })

    Recipient->>Socket: emit('message:read', { messageId, conversationId })
    Socket->>DB: UPSERT receipt (status: READ) & update lastReadMessageId
    Socket->>Sender: emit('message:read', { messageId, timestamp })
```

## Idempotency
Clients generate a client UUID (`clientGeneratedId`) before transmission. If a mobile device loses network connectivity and reconnects, duplicate socket deliveries are ignored because the backend performs an index lookup on `clientGeneratedId` before creating a new message.

## Deletion Semantics
1. **Delete for Me**: Inserts a reference into `message_deleted_for_users`. The message remains visible to the other participant but is omitted from queries for the requesting user.
2. **Delete for Everyone**: Allowed within 24 hours of creation. The content is replaced with `"This message was deleted"` and `isDeletedForEveryone` is set to `true`.

