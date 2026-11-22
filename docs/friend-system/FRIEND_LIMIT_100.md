# Strict 100-Friend Limit & Relationship System

## Mandatory 100-Friend Ceiling
Every user account is restricted to a maximum of **100 friends**. This is enforced at the database transaction level to prevent race conditions from concurrent requests.

```mermaid
flowchart TD
    Request["User B clicks 'Accept Friend Request' from User A"] --> TxStart["Begin PostgreSQL Serializable / Repeatable Read Transaction"]
    TxStart --> CheckUserB["COUNT(friendships WHERE userId = User B)"]
    CheckUserB --> EvalB{"Count >= 100?"}
    EvalB -- Yes --> RejectB["Abort: 'You have reached the maximum limit of 100 friends'"]
    
    EvalB -- No --> CheckUserA["COUNT(friendships WHERE userId = User A)"]
    EvalA{"Count >= 100?"}
    CheckUserA --> EvalA
    EvalA -- Yes --> RejectA["Abort: 'The other user has reached their limit of 100 friends'"]
    
    EvalA -- No --> UpdateRequest["UPDATE friend_requests SET status = 'ACCEPTED'"]
    UpdateRequest --> InsertPair1["INSERT INTO friendships (userId: B, friendId: A)"]
    InsertPair1 --> InsertPair2["INSERT INTO friendships (userId: A, friendId: B)"]
    InsertPair2 --> TxCommit["COMMIT Transaction"]
    TxCommit --> Success["Friendship Established (Available in Chat)"]
```

## Private Chat Prerequisite (Facebook Model)
Users **cannot** message non-friends. Before a 1-on-1 private conversation can be instantiated or messages transmitted, the system asserts:
```typescript
const isFriend = await prisma.friendship.findFirst({
  where: { userId: senderId, friendId: recipientId }
});
if (!isFriend) {
  throw new Error('You must be accepted friends with this user to start a conversation');
}
```
If a user is unfriended or blocked, further private messaging between the pair is blocked immediately.

