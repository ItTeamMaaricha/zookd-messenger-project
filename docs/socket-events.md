# Socket.IO Real-Time Events

Defined in `SOCKET_EVENTS` (`packages/shared/src/constants/index.ts`). Connections authenticate via JWT handshake (`auth.token`) and join `user:<userId>`, `device:<deviceId>` (when provided), and `conversation:<conversationId>` rooms.

## Presence & Rooms
- `conversation:join`, `conversation:leave`
- `user:online`, `user:offline`

## Messaging & Typing
- `message:send` (client $\rightarrow$ server with ack)
- `message:new`, `message:edited`, `message:deleted`, `message:delivered`, `message:read`
- `message:reaction`, `message:pinned`, `message:starred`
- `typing:start`, `typing:stop`

## Devices, Admin & Account Lifecycle
- `device:registered`, `device:revoked`
- `admin:log`, `admin:otp` (real-time admin console telemetry & generated OTP monitor stream)
- `subscription:updated`
- `account:deleted` (forces immediate disconnect across active sessions)

## WebRTC & SFU Call Signaling
- `call:initiate`, `call:incoming`, `call:ringing`, `call:accept`, `call:reject`, `call:cancel`, `call:busy`, `call:mute`, `call:end`
- `call:offer`, `call:answer`, `call:ice-candidate`
- `call:escalated` (notifies P2P participants to transition into LiveKit SFU room)
- `call:participant:invited` (notifies newly invited friend to join LiveKit SFU room)

## Notifications & App Updates (OTA)
- `notification:new`, `notification:read`, `notification:deleted`
- `app:update_available` (broadcasts published `AppReleaseInfo` so running Android clients detect updates immediately)
