# Individual Peer-to-Peer Voice Calling

## Architecture (`SocketContext.tsx`, `CallsService`, `SocketServer`)
1-on-1 audio calls use **WebRTC** (`DTLS-SRTP`, Opus codec, `echoCancellation`, `noiseSuppression`, `autoGainControl`) with Socket.IO signaling and `GET /api/v1/calls/ice-servers` (Google STUN + optional Coturn TURN).

## Call Lifecycle & State Machine
- **Initiate**: Caller calls `POST /api/v1/calls` (validates mutual friendship & block list, creates `CallSession` (`mode=P2P`) + `CallRecord`, and emits `call:incoming` directly to the recipient from `CallsController.initiate()`), and clients deduplicate `call:incoming` by `callId`.
- **Ringing & Busy**: Recipient responds with `call:ringing`, or `call:busy` if already in an active call.
- **Missed Timeout**: Caller auto-cancels after 45 seconds (`MISSED` + `call:cancel`).
- **Media Negotiation**: On `call:accept`, caller creates `RTCPeerConnection`, gathers ICE candidates, sends `call:offer`, recipient responds with `call:answer`, and queued ICE candidates are flushed.
- **Reconnection**: On `iceConnectionState === 'disconnected'`, caller triggers `createOffer({ iceRestart: true })` to recover from transient network drops.
- **Controls**: Real microphone track mute (`track.enabled` + `call:mute`), audio output device switching (`setSinkId`), call duration timer, and `pc.getStats()` RTT-based network quality indicator (`GOOD` / `FAIR` / `POOR`).

## Native & Web Mobile Calling (`apps/mobile`)
- Both Web (`SocketContext.tsx`) and Mobile (`chat/[id].tsx`, `friends.tsx`, `_layout.tsx`, `call/[id].tsx`) call `POST /api/v1/calls` followed by `socket.emit('call:initiate', ...)` so 1-on-1 incoming call notifications trigger bidirectionally between Web and Mobile.
- Mobile handles full Socket.IO signaling (`call:ringing`, `call:accept`, `call:offer`, `call:answer`, `call:ice-candidate`, `call:mute`, `call:reject`, `call:cancel`, `call:end`, 45s timeout) and runs WebRTC `RTCPeerConnection` audio on Expo Web / WebRTC-enabled dev builds.
- On Android/iOS native devices (`apps/mobile`), full locked-screen background ringing and native WebRTC audio require an **Expo Development Build / EAS native build** with `react-native-webrtc`, Android Telecom / foreground service (`FCM`), and iOS `CallKit` / `PushKit` (not supported inside Expo Go).
