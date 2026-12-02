# Testing Strategy & Automated QA

> See also the quick verification summary in [`docs/testing.md`](../testing.md) and [`docs/troubleshooting.md`](../troubleshooting.md).

## 1. Automated Unit, Crypto & Module Tests (Vitest)

The project uses **Vitest** across the backend test suite (`backend/tests/` — **8 test files / 32 tests**).

### Executing Unit Tests
```bash
pnpm test
# Or specifically backend:
pnpm test:backend
```

### Verified Test Suites

1. **E2EE Cryptography (`backend/tests/e2ee-crypto.test.ts`)**:
   - X3DH key agreement & bidirectional Double Ratchet encryption/decryption.
   - Group Sender Key distribution & decryption (`GROUP_SENDER_KEY`).
   - Deterministic 60-digit Safety Number matching (`computeSafetyNumber`).
   - Client-side AES-256-GCM attachment encryption/decryption round-trips & tampered ciphertext rejection.

2. **Device Keys, Group Calls & Escalation (`backend/tests/devices-and-calls.test.ts`)**:
   - Linked device bundle registration, OTPK replenishment, pre-key bundle claims, and device revocation.
   - Friend-only `/api/v1/calls/group` SFU room creation and `P2P -> SFU_GROUP` escalation (`POST /api/v1/calls/:id/escalate`).

3. **Strict 100-Friend Limit (`backend/tests/friend-limit.test.ts`)**:
   - Rejection when recipient or sender has reached 100 friends.
   - Atomic transaction verification preventing race conditions under concurrent requests.

4. **Messaging Rules (`backend/tests/messaging-rules.test.ts`)**:
   - Rejection of messages between non-friends.
   - Successful delivery between accepted friends, 15-minute edit window, and independent archiving.

5. **Master Account Deletion (`backend/tests/account-deletion.test.ts`)**:
   - Exact phrase verification (`DELETE MY ACCOUNT PERMANENTLY`), cascade destruction, and zero-PII `AccountDeletionAudit` records.

6. **Password Auth, Schema & Firebase Verification (`backend/tests/auth-password.test.ts`)**:
   - Argon2id password hashing, Zod validation schemas, and Firebase token error handling.

7. **SMS Service & Phone Normalization (`backend/tests/sms-service.test.ts`)**:
   - International E.164 normalization (`+1`, `+91`, `+44`) and provider dispatch.

8. **Real-Time Socket & Typing Status (`backend/tests/realtime-socket.test.ts`)**:
   - `message:new` broadcasts, `typing:start` / `typing:stop`, and `clientGeneratedId` idempotency.

---

## 2. Live End-to-End Backend Audits

Both live integration scripts test real PostgreSQL persistence, REST endpoints, and Socket.IO clusters against a running backend (`http://localhost:4000` by default):

```bash
# Linux/macOS: start backend with `pnpm dev:backend` (Windows 10: `pnpm dev:backend:win`)
pnpm --filter @messenger/backend exec tsx tests/full-backend-audit.ts
pnpm --filter @messenger/backend exec tsx tests/modernized-e2e-audit.ts
```

They verify end-to-end flows including:
- Health (`/health`) and Prometheus metrics (`/metrics`)
- Auth OTP, registration, password login, token refresh
- Linked E2EE device key registration + OTPK claim + server-blind `[Encrypted Message]` persistence + reactions/pin/star
- Encrypted AES-256-GCM attachment upload/download + physical `.enc` deletion
- Group calling (`SFU_GROUP`) + live P2P-to-SFU escalation (`CallSession`)
- Master Permanent Account Deletion + immediate `account:deleted` WebSocket eviction

---

## 3. Manual Full-Stack & Hosted API QA

### Testing Against Local Stack
1. **Linux/macOS**: `pnpm use:local && pnpm dev` (**Windows 10**: `pnpm use:local:win && pnpm dev:win`).
2. Open Web (`http://localhost:5173`) and Mobile Emulator (Android auto-maps `localhost` → `10.0.2.2`).
3. Sign in as **Alice Johnson** (`+1` / `0000000001`) on Web and **Shashank** (`+91` / `8004669175`) on Mobile using `Password123!` or `password123`.
4. Verify E2EE text messages, Safety Numbers, linked devices, encrypted media/voice notes, reactions/pin/star/forward/search, P2P & group audio calls, archiving, and account deletion.

### Testing Local Web Against Hosted Render Backend
1. Run `pnpm use:hosted` (or `pnpm use:hosted:win` on Windows) and `pnpm dev:web`.
2. Ensure hosted demo accounts are seeded (`GET https://zookd-messenger-project.onrender.com/api/v1/auth/seed-demo-accounts`).
3. Verify login on [http://localhost:5173](http://localhost:5173) against `https://zookd-messenger-project.onrender.com`.
