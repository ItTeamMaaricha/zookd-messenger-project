# Testing Strategy & Automated QA

## Automated Test Coverage

The project uses **Vitest** for backend unit and integration testing.

### Executing Tests
```bash
pnpm test
```

### Critical Scenarios Verified

1. **Strict 100-Friend Limit (`tests/friend-limit.test.ts`)**:
   - Rejection when recipient has 100 friends.
   - Rejection when sender has 100 friends.
   - Permission when both users have available capacity (< 100).
   - Atomic verification preventing race conditions under concurrent requests.

2. **Messaging Restrictions (`tests/messaging-rules.test.ts`)**:
   - Rejection of messages between non-friends.
   - Successful delivery between accepted friends.
   - Enforcement of the 15-minute message edit window.
   - Independence of user-specific chat archiving.

3. **Master Account Deletion (`tests/account-deletion.test.ts`)**:
   - Exact phrase verification (`DELETE MY ACCOUNT PERMANENTLY`).
   - Cascade destruction of user records, sessions, media, and friendships.
   - Complete absence of Personally Identifiable Information (PII) in audit records.

