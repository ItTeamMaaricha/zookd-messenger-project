# Security & Privacy Model

> See detailed cryptographic & multi-device security specifications in [`docs/security/e2ee.md`](./e2ee.md), [`docs/security/key-management.md`](./key-management.md), and [`docs/security/device-management.md`](./device-management.md).

## Threat Analysis & Countermeasures

| Threat Vector | Mitigation Strategy |
|---|---|
| **Server-Side Message Exposure** | End-to-End Encryption (X3DH + Double Ratchet for 1-on-1, Sender Keys for groups via `@noble/*`). Database persists `[Encrypted Message]` fallback content + per-recipient `EncryptedMessageEnvelope`. |
| **Attachment & Voice Note Snooping** | Client-side **AES-256-GCM** encryption of media/voice payloads (`<= 50 MB`) prior to upload; file keys and IVs travel exclusively inside E2EE envelopes. |
| **SMS OTP Brute Force** | Max 5 failed attempts per OTP record; 60s cooldown; IP-based rate limiting (3 requests/min). |
| **Credential & Token Theft** | Short-lived JWT access tokens (15m); Argon2id hashed refresh tokens stored in database; automatic rotation on use. |
| **Unauthorized Messaging & Calls** | Mandatory friendship authorization check prior to message ingestion or call initiation on both REST and WebSocket channels. |
| **Friend Limit Circumvention** | Enforced at database transaction level via atomic count checks (`MAX_FRIENDS_LIMIT = 100`) on both users. |
| **Log & Secret Leakage** | Redacted `pino` structured logger strips authorization headers, passwords, tokens, and OTPs (`metrics.service.ts`). |
| **Eavesdropping / MITM** | Mandatory TLS 1.3 for all HTTP/WSS traffic, 60-digit Safety Number verification (`computeSafetyNumber`), DTLS-SRTP for 1-on-1 P2P audio, and `ExternalE2EEKeyProvider` frame encryption for LiveKit SFU group calls. |
| **Recoverable Account Deletion** | Atomic hard-deletion of records (`UserDevice`, `OneTimePreKey`, `EncryptedMessageEnvelope`, `CallSession`, `MediaObject`), physical file purge, Redis flush, and immediate `SocketServer.evictUser` (`account:deleted`). |

## Network Security Headers
The backend integrates **Helmet** to enforce:
- HTTP Strict Transport Security (HSTS)
- X-Content-Type-Options: nosniff
- X-Frame-Options: DENY
- Cross-Origin Resource Policy (CORP)

