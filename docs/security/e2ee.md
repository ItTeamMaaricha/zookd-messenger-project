# Zookd Messenger — End-to-End Encryption (E2EE)

## Cryptographic Primitives
All cryptography uses audited pure-TypeScript implementations from `@noble/curves`, `@noble/hashes`, and `@noble/ciphers` in [e2ee.ts](file:///d:/Softfix%20Projects/shashank/zookd-messenger-project/packages/shared/src/crypto/e2ee.ts) (no custom primitives):
- **Diffie-Hellman Key Agreement**: `X25519` (`@noble/curves/ed25519.js`)
- **Signatures**: `Ed25519` (`@noble/curves/ed25519.js`)
- **Key Derivation**: `HKDF-SHA256` & `SHA-256` (`@noble/hashes/hkdf.js`, `@noble/hashes/sha2.js`)
- **Authenticated Encryption (AEAD)**: `AES-256-GCM` with 12-byte random nonces and Associated Data binding (`@noble/ciphers/aes.js`)

## 1-on-1 Session Flow (X3DH + Double Ratchet)
1. Each client generates a `LocalDeviceKeyBundle` containing an X25519 identity key, Ed25519 signing identity key, signed prekey (`Ed25519`-signed), and 20 initial X25519 one-time prekeys (OTKs), registering public keys via `POST /api/v1/devices/register`.
2. When initiating a session, the sender fetches the recipient's active device prekey bundles (`GET /api/v1/devices/user/:userId/bundles` or `/conversation/:id/bundles`), which atomically consumes one OTK per device inside a Prisma `$transaction`.
3. `initX3dhSession()` verifies the Ed25519 signed prekey signature, computes `DH1 || DH2 || DH3 [|| DH4]`, derives a 32-byte root secret via `HKDF-SHA256`, and initializes a `DoubleRatchetSessionState`.
4. Each message advances the sending/receiving chain (`ratchetEncrypt` / `ratchetDecrypt`) and performs a DH ratchet step on direction change, supporting up to `MAX_SKIP = 100` out-of-order skipped message keys.
5. Associated Data (`AAD`) binds `${conversationId}:${senderDeviceId}:${recipientDeviceId}|${dhPub}|${pn}|${n}` so envelopes cannot be transplanted across chats or devices.

## Group Messaging Flow (Sender Keys)
1. Each sender device maintains a `SenderKeyState` per group (`chainKey`, `iteration`, and an `Ed25519` sender signing keypair).
2. Group payloads are encrypted once using `senderKeyEncrypt` and signed with the sender's `Ed25519` group key, while the `SenderKeyDistributionPayload` is delivered pairwise over each participant device's Double Ratchet session.

## Safety Numbers & Server-Blind Storage
- `computeSafetyNumber()` hashes the lexicographically sorted pair of `identityDhPublicKey`s into a symmetric 60-digit verification code displayed in the Web chat header modal.
- `MessagesService.sendMessage()` stores `[Encrypted Message]` in `Message.content` whenever `isEncrypted` and `envelopes` are present; plaintext never hits PostgreSQL.
