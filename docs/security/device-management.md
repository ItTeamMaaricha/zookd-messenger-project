# Device Management & Multi-Device Sessions

## Device Model (`UserDevice` & `OneTimePreKey`)
Each registered client creates a unique `deviceId` (e.g., `web_<uuid>` or `android_<timestamp>_...`) stored in `UserDevice`:
- `registrationId` (31-bit integer)
- `identityDhPublicKey` (X25519) & `identitySigningPublicKey` (Ed25519)
- `signedPreKeyId`, `signedPreKeyPublic`, `signedPreKeySignature`
- `isRevoked`, `lastSeenAt`

## Endpoints (`/api/v1/devices`)
| Method | Path | Purpose |
|---|---|---|
| `GET` | `/api/v1/devices` | List current user's registered devices and remaining OTK counts |
| `POST` | `/api/v1/devices/register` | Register or refresh a device's public key bundle & OTKs |
| `POST` | `/api/v1/devices/:deviceId/prekeys` | Replenish OTKs and optionally rotate the signed prekey |
| `DELETE` | `/api/v1/devices/:deviceId` | Revoke a device (`isRevoked = true`, deletes unused OTKs, emits `device:revoked`) |
| `GET` | `/api/v1/devices/user/:userId/bundles` | Fetch active device prekey bundles for a friend or self |
| `GET` | `/api/v1/devices/conversation/:conversationId/bundles` | Fetch active device bundles for all conversation participants |

## Revocation & Multi-Device Delivery
- On message send, `WebE2eeManager` / `MobileE2eeManager` encrypts an envelope for every non-revoked device returned for the conversation's participants.
- Revoking a device in **Settings → E2EE Linked Devices** immediately sets `isRevoked = true`, purges its remaining `OneTimePreKey` records, and emits `device:revoked` over Socket.IO.
