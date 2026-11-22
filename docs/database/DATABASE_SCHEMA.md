# Database Schema & Data Integrity Design

The application uses **PostgreSQL 16** managed through **Prisma ORM**. The data architecture guarantees relational consistency, ACID transactions for friendship constraints, and cascading hard deletion.

## Entity Relationship Diagram (ERD)

```mermaid
erDiagram
    User ||--o| UserProfile : owns
    User ||--o{ UserSession : has
    User ||--o{ Friendship : participates
    User ||--o{ FriendRequest : sends_or_receives
    User ||--o{ BlockedUser : blocks_or_blocked
    User ||--o{ ConversationParticipant : joins
    User ||--o{ Message : authors
    User ||--o{ MessageReceipt : acknowledges
    User ||--o{ CallRecord : participates
    User ||--o{ PushToken : registers

    Conversation ||--|{ ConversationParticipant : contains
    Conversation ||--o{ Message : hosts
    Conversation ||--o{ GroupMember : administers
    Message ||--o{ MessageAttachment : attaches
    Message ||--o{ MessageReceipt : tracks
    Message ||--o{ MessageDeletedForUser : hides_for
```

## Core Relational Tables

### 1. `users` & `user_profiles`
- `users`: Primary identity keyed by E.164 phone number (`phoneNumber` with unique constraint).
- `user_profiles`: Separates public/friend visibility (`displayName`, unique `username`, `avatarUrl`, `isOnline`, `lastSeenPrivacy`).

### 2. `friendships` & `friend_requests`
- `friendships`: Stores accepted relationships as bidirectional pairs (`userId`, `friendId`).
- Unique compound index `@@unique([userId, friendId])` prevents duplicate records.
- **Strict 100-Friend Limit**: Atomically verified inside PostgreSQL transaction before any insert.

### 3. `conversations`, `participants`, & `messages`
- `conversations`: Discriminated by `type` (`PRIVATE` vs `GROUP`).
- `conversation_participants`: Contains `isArchived` per participant, allowing independent conversation archiving without affecting other participants.
- `messages`: Persists author, content, type (TEXT, IMAGE, FILE, AUDIO), and client-generated UUID for idempotency.
- `messages_deleted_for_users`: Implements "Delete for Me" by suppressing visibility per user while retaining data for the other participant.

### 4. `account_deletion_audits`
- Contains zero Personally Identifiable Information (PII).
- Retains only random UUID `jobId`, execution timestamp, completion status, and aggregated purge counters (`purgedMessages`, `purgedFriendships`).

