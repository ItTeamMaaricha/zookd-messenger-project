# Individual Peer-to-Peer Voice Calling

## Architecture (`SocketContext.tsx`, `CallsService`, `SocketServer`)
1-on-1 audio calls use **WebRTC** (`DTLS-SRTP`, Opus codec, `echoCancellation`, `noiseSuppression`, `autoGainControl`) with Socket.IO signaling and `GET /api/v1/calls/ice-servers` (Google STUN + optional Coturn TURN).

## Call Lifecycle & State Machine
- **Initiate**: Caller calls `POST /api/v1/calls` (validates mutual friendship & block list, creates `CallSession` (`mode=P2P`) + `CallRecord`, and emits `call:incoming` directly to the recipient from `CallsController.initiate()`). Clients do not emit a second `call:initiate`; they deduplicate `call:incoming` by `callId`.
- **Ringing & Busy**: Recipient responds with `call:ringing`, or `call:busy` if already in an active call.
- **Answer / Decline**: `POST /api/v1/calls/:id/respond` is the authoritative, idempotent accept/reject path. The backend persists the call state and emits the corresponding Socket.IO event; clients must not also emit a second `call:accept` or `call:reject`.
- **Missed Timeout**: Caller auto-cancels after 45 seconds (`MISSED` + `call:cancel`).
- **Media Negotiation**: On `call:accept`, caller creates `RTCPeerConnection`, gathers ICE candidates, sends `call:offer`, recipient responds with `call:answer`, and queued ICE candidates are flushed.
- **Reconnection**: On `iceConnectionState === 'disconnected'`, caller triggers `createOffer({ iceRestart: true })` to recover from transient network drops.
- **Controls**: Real microphone track mute (`track.enabled` + `call:mute`), audio output device switching (`setSinkId`), call duration timer, and `pc.getStats()` RTT-based network quality indicator (`GOOD` / `FAIR` / `POOR`).

## Native & Web Mobile Calling (`apps/mobile`)
- Both Web (`SocketContext.tsx`) and Mobile (`call-manager.tsx`, `chat/[id].tsx`, `friends.tsx`) start calls through `POST /api/v1/calls`; the controller emits the incoming socket event and dispatches push notifications, avoiding duplicate initiation.
- Mobile handles full Socket.IO signaling (`call:ringing`, `call:accept`, `call:offer`, `call:answer`, `call:ice-candidate`, `call:mute`, `call:reject`, `call:cancel`, `call:end`, 45s timeout) and runs WebRTC `RTCPeerConnection` audio on Expo Web / WebRTC-enabled dev builds.
- Mobile Back and the in-call Minimize control pop the call screen without destroying the provider-owned WebRTC/LiveKit session; the root `MiniCallCard` restores the call, toggles mute, or ends it. The Web client similarly keeps the call session in `SocketProvider` while its call modal is minimized.
- Mobile `/calls` and Web's Calls destination load a shared backend call-history feed. It includes P2P records, SFU sessions, and rejected group invitations; direct-call rows offer a callback action.
- `GET /api/v1/calls/active` is used on reconnect/app resume to expire stale P2P rings, recover active sessions, and surface pending group invitations even if their original socket event was missed.
- Foreground incoming calls are surfaced in-app over Socket.IO. Background/closed-app native push requires an Expo push token (an EAS project ID plus configured Expo push credentials); Android call actions are supported by the native notification category. Native incoming-call behavior must be tested in an installed development/production build, not Expo Go. The repository does not include CallKit/PushKit or Android Telecom integration, so it does not claim a native full-screen/OS call UI.
