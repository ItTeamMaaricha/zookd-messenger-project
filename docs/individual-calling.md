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
- Foreground incoming calls are surfaced in-app over Socket.IO. Android registers an FCM device token and sends high-priority FCM HTTP v1 data messages to a native Expo Firebase Messaging service. The service posts an Android `CallStyle` notification (Android 12+) with Answer/Decline actions, a ringtone/vibration call channel, and a full-screen incoming-call screen when Android permits full-screen intents. The linked route lets the user answer or decline through the authoritative call API; call dismissal pushes cancel stale native alerts. An Android EAS project ID is not required for this direct FCM path, but the backend must have `FCM_SERVICE_ACCOUNT_JSON` configured and the native build must include the project's `google-services.json`.
- Android 13+ users must grant notification permission. Android 14+ may require enabling full-screen notifications for Zookd Messenger in system settings; without it, Android still shows the CallStyle notification and its actions but may not launch the full-screen screen. Force-stopping the app in Android Settings prevents FCM delivery until the user opens it again, and some manufacturers may delay background delivery.
- iOS and Web continue to use their existing notification paths; iOS remote push needs EAS/APNs credentials. Native push and WebRTC calling must be tested in an installed development/production build, not Expo Go. This project uses Android CallStyle notifications but does not implement Android Telecom `ConnectionService` or iOS CallKit/PushKit.

Android references: [Expo push setup](https://docs.expo.dev/push-notifications/push-notifications-setup/), [FCM HTTP v1 migration](https://firebase.google.com/docs/cloud-messaging/migrate-v1), and [Android CallStyle notifications](https://developer.android.com/develop/ui/views/notifications/call-style).
