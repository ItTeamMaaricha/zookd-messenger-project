# Key Management & Storage Boundaries

## Private Key Storage
- **Web (`apps/web/src/lib/e2eeClient.ts`)**: Device private keys (`identityDhPrivateKeyB64`, `identitySigningPrivateKeyB64`, `signedPreKeyPrivateB64`, `oneTimePreKeys`), Double Ratchet session states, and group Sender Keys are persisted locally in browser storage and **never sent to the backend**.
- **Mobile (`apps/mobile/lib/e2eeMobile.ts`)**: Device private keys, session states, and local decrypted cache are stored in OS-backed encrypted storage via **`expo-secure-store`** (iOS Keychain / Android Keystore) using `react-native-get-random-values` for CSPRNG entropy.

## Prekey Replenishment & Signed Prekey Rotation
- One-time prekeys are marked `isUsed = true` atomically when fetched by a peer (`devices.service.ts`).
- Clients replenish one-time prekeys and rotate signed prekeys via `POST /api/v1/devices/:deviceId/prekeys`.

## Attachment Encryption Keys
- Attachments and voice notes are encrypted client-side with a fresh 32-byte random `mediaKey` and 12-byte `iv` (`AES-256-GCM`) before upload (`encryptAttachmentBytes`).
- `mediaKeyB64`, `ivB64`, and `ciphertextSha256B64` are placed inside the E2EE message envelope (`DecryptedMediaPointer`)—the media storage backend only holds encrypted bytes.

## Account Deletion Key Purge
- Master Permanent Account Deletion cascades through `UserDevice`, `OneTimePreKey`, `EncryptedMessageEnvelope`, `MediaObject`, and `MessageAttachment`, deleting both database keys/envelopes and physical encrypted blobs.
