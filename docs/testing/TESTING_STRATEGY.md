# Testing Strategy & Automated QA

## 1. Automated Unit & Component Tests (Vitest)

The project uses **Vitest** across the backend test suite (`backend/tests/`).

### Executing Unit Tests
```bash
pnpm test
# Or specifically backend:
pnpm test:backend
```

### Verified Test Suites

1. **Strict 100-Friend Limit (`backend/tests/friend-limit.test.ts`)**:
   - Rejection when recipient has 100 friends.
   - Rejection when sender has 100 friends.
   - Permission when both users have available capacity (< 100).
   - Atomic transaction verification preventing race conditions under concurrent requests.

2. **Messaging Rules (`backend/tests/messaging-rules.test.ts`)**:
   - Rejection of messages between non-friends.
   - Successful delivery between accepted friends.
   - Enforcement of the 15-minute message edit window.
   - Independence of user-specific chat archiving.

3. **Master Account Deletion (`backend/tests/account-deletion.test.ts`)**:
   - Exact phrase verification (`DELETE MY ACCOUNT PERMANENTLY`).
   - Cascade destruction of user records, sessions, media, and friendships.
   - Complete absence of Personally Identifiable Information (PII) in audit records.

4. **Password Auth, Schema & Firebase Verification (`backend/tests/auth-password.test.ts`)**:
   - Argon2id password hashing and verification.
   - Login rejection for invalid/non-existent users.
   - Zod schema validation for `signupWithPasswordSchema` and `resetPasswordSchema` (6+ chars).
   - Firebase token validation error handling.

5. **SMS Service & Phone Normalization (`backend/tests/sms-service.test.ts`)**:
   - International E.164 normalization (`+1`, `+91`, `+44`).
   - `MockSmsProvider` devOtp generation and `CustomHttpSmsProvider` template substitution.

6. **Real-Time Socket & Typing Status (`backend/tests/realtime-socket.test.ts`)**:
   - `message:new` broadcast across conversation and user rooms.
   - `typing:start` / `typing:stop` indicator delivery to recipients.
   - Client-generated UUID (`clientGeneratedId`) deduplication against optimistic updates.

---

## 2. Full End-to-End Backend Integration Audit

`backend/tests/full-backend-audit.ts` tests the entire live REST + Socket.IO lifecycle against a running server (`http://localhost:4000` by default):

```bash
# Ensure backend is running (pnpm dev:backend), then run:
npx tsx backend/tests/full-backend-audit.ts
```

It verifies live database persistence and API behavior for:
- Health check (`/health`)
- OTP dispatch, registration, password login, and token refresh
- Friend requests, mutual friendship, 100-friend cap, and non-friend messaging block
- Real-time Socket.IO messaging, receipts, editing, deleting, and archiving
- Group creation & friends-only membership rules
- Master Permanent Account Deletion end-to-end

---

## 3. Manual Full-Stack & Hosted API QA

### Testing Against Local Stack
1. Run `pnpm use:local` and `pnpm dev`.
2. Open Web (`http://localhost:5173`) and Mobile Emulator (Android auto-maps `localhost` $\rightarrow$ `10.0.2.2`).
3. Sign in as **Alice Johnson** (`+1` / `0000000001`) on Web and **Shashank** (`+91` / `8004669175`) on Mobile using `Password123!` or `password123`.
4. Verify instant messaging, typing indicators, WebRTC audio calling (via chat header phone icon), group chats, archiving, password reset, and account deletion.

### Testing Local Web Against Hosted Render Backend
1. Run `pnpm use:hosted` and `pnpm --filter @messenger/web dev`.
2. Ensure hosted demo accounts are seeded:
   ```bash
   curl -s https://zookd-messenger-project.onrender.com/api/v1/auth/seed-demo-accounts
   ```
3. Verify login on [http://localhost:5173](http://localhost:5173) against `https://zookd-messenger-project.onrender.com`.
