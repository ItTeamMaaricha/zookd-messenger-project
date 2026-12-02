# Individual Peer-to-Peer Voice Calling

## Architecture (`SocketContext.tsx`, `CallsService`, `SocketServer`)
1-on-1 audio calls use **WebRTC** (`DTLS-SRTP`, Opus codec, `echoCancellation`, `noiseSuppression`, `autoGainControl`) with Socket.IO signaling and `GET /api/v1/calls/ice-servers` (Google STUN + optional Coturn TURN).

## Call Lifecycle & State Machine
- **Initiate**: Caller calls `POST /api/v1/calls` (validates mutual friendship & block list, creates `CallSession` (`mode=P2P`) + `CallRecord`), then emits `call:initiate`.
- **Ringing & Busy**: Recipient responds with `call:ringing`, or `call:busy` if already in an active call.
- **Missed Timeout**: Caller auto-cancels after 45 seconds (`MISSED` + `call:cancel`).
- **Media Negotiation**: On `call:accept`, caller creates `RTCPeerConnection`, gathers ICE candidates, sends `call:offer`, recipient responds with `call:answer`, and queued ICE candidates are flushed.
- **Reconnection**: On `iceConnectionState === 'disconnected'`, caller triggers `createOffer({ iceRestart: true })` to recover from transient network drops.
- **Controls**: Real microphone track mute (`track.enabled` + `call:mute`), audio output device switching (`setSinkId`), call duration timer, and `pc.getStats()` RTT-based network quality indicator (`GOOD` / `FAIR` / `POOR`).

## Native Mobile Requirement
- Web browser WebRTC works out of the box.
- On Android/iOS (`apps/mobile`), full native WebRTC + locked-screen background ringing requires an **Expo Development Build / EAS native build** with `react-native-webrtc`, Android Telecom / foreground service (`FCM`), and iOS `CallKit` / `PushKit` (not supported inside Expo Go).
