# Group Call Security & End-to-End Media Encryption

## Security Distinction: DTLS-SRTP vs. SFU E2EE
Standard WebRTC **DTLS-SRTP** encrypts media between each participant and the SFU, meaning the SFU server terminates DTLS and can inspect decrypted audio frames if no extra layer is applied.

## Implemented LiveKit E2EE Layer (`SocketContext.tsx`)
- When initiating or escalating to an SFU group call, the backend generates a session `e2eeKeySalt` (32 random bytes, Base64).
- On Web browsers supporting **WebRTC Encoded Transforms** (`window.RTCRtpScriptTransform`), `SocketContext.tsx` configures `livekit-client` with `ExternalE2EEKeyProvider` and `livekit-client/e2ee-worker` so audio frames are encrypted/decrypted at the endpoints before reaching LiveKit.
- **Actual Security Guarantees & Limitations**:
  - In browsers supporting `RTCRtpScriptTransform`, LiveKit forwards encrypted audio frames without accessing plaintext audio.
  - Because `e2eeKeySalt` is currently coordinated via the authenticated session payload (rather than exchanged purely inside pairwise Signal Double Ratchet envelopes), treat the current SFU key distribution as **server-coordinated frame encryption** and move key distribution into pairwise Double Ratchet envelopes if strict server-blind SFU key isolation is required in a future phase.
  - On browsers without `RTCRtpScriptTransform`, `SocketContext` logs a warning and falls back to transport-level `DTLS-SRTP`.
