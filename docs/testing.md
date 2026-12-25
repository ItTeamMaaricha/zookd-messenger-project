# Testing Strategy & Verification

## Automated Suites (`backend/tests/`)
- `e2ee-crypto.test.ts` — X3DH handshake, Double Ratchet forward secrecy & out-of-order decryption, safety numbers, Group Sender Keys + rotation, AES-256-GCM attachment encryption + SHA-256 tamper rejection
- `devices-and-calls.test.ts` — ICE server config, friend-gated prekey bundle lookup, SFU escalation authorization, server-blind encrypted message storage
- `friend-limit.test.ts` — Atomic 100-friend cap
- `messaging-rules.test.ts` — Friend-only messaging gate, 15m edit window, **text-only post-send edit enforcement** (rejecting `IMAGE`/`FILE`/`VOICE`/`VIDEO`/`AUDIO`/`SYSTEM` and messages with attachments), independent archive
- `appearance-preferences.test.ts` — Dark/Light/System `themeMode` and primary color validation & fallback
- `account-deletion.test.ts` — Master deletion cascade & zero-PII audit
- `auth-password.test.ts`, `sms-service.test.ts`, `realtime-socket.test.ts`, `admin-otp.test.ts`, `conversations-permanent-delete.test.ts`, `profile-settings.test.ts`
- `notifications-and-call-sync.test.ts` — Multi-device push, preferences, delivery telemetry & authoritative call sync
- `releases-ota.test.ts` — F-Droid Android OTA version check, Neon `AppRelease` upsert, socket broadcast & `APP_UPDATE` dispatch
- `modernized-e2e-audit.ts` — Live E2EE, Socket.IO, Group Sender Keys, media, appearance sync, and P2P→SFU call escalation audit

## Running Verification Commands
- **Build shared & API SDK**: `pnpm --filter @messenger/shared build` & `pnpm --filter @messenger/api-client build`
- **Backend Vitest** (with Postgres `5433` or Neon `DATABASE_URL`): `pnpm test` (15 files, 78 tests, including `calling-spec-compliance.test.ts` covering per-call E2EE media key domain separation, idempotent `clientRequestId`, `CallSetting` enforcement, atomic `acceptedDeviceId` accept, participant removal key rotation, ringing call expiry, and audio/video conferencing upgrades)
- **Backend & Mobile Typecheck**: `pnpm typecheck` & `pnpm --filter @messenger/mobile exec tsc --noEmit`
- **Web Production Build**: `cd apps/web && npm run build`
- **Admin Next.js Build**: `cd apps/admin && npx tsc --noEmit && npm run build`
- **Live OTA Release Endpoints**: `curl https://zookd-messenger-api.onrender.com/api/v1/releases/apk/check?versionCode=2` & `GET /api/v1/releases/apk/history`
- **Live End-to-End Integration Audit**: `npx tsx backend/tests/full-backend-audit.ts` (against live backend)
