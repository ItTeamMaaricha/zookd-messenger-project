# Group Voice & Video Conferencing & Live Escalation (LiveKit SFU)

## SFU Choice: LiveKit
Zookd Messenger uses **LiveKit** (`livekit-server-sdk` on backend + `livekit-client` / `@livekit/react-native` on Web & Mobile with simulcast & `ExternalE2EEKeyProvider`) rather than Mesh WebRTC so multi-party audio and video conferencing scales cleanly without $N(N-1)/2$ client uploads, with automatic `WEBRTC_MESH` multi-party fallback when LiveKit is unconfigured.

## Group Conference Creation
1. From any group chat header, clicking Voice or Video Call calls `POST /api/v1/calls/group` with `callType: 'AUDIO' | 'VIDEO'`.
2. Backend verifies conversation membership & `CallSetting.allowGroupInvites`, creates a `CallSession` (`mode = SFU_GROUP`, `callType`, unique `roomName`, `keyEpoch = 1`, `maxParticipants`), invites group members via `call:participant:invited` + wake-up push notifications (without plaintext key salts), and mints scoped short-lived LiveKit JWTs via `POST /api/v1/calls/:id/join-token` (or `WEBRTC_MESH` fallback when LiveKit is unconfigured). Clients support camera toggles, front/back switching, screen sharing (`getDisplayMedia` on Web), speaking indicators (`call:media-state`), and responsive multi-tile speaker grids.
3. Initiators publish per-device X3DH-encrypted `CallKeyEnvelope`s (`POST /api/v1/calls/:id/keys`) and SFU clients install the key into LiveKit `ExternalE2EEKeyProvider`, failing closed if the epoch key cannot be decrypted. Invitees can accept or decline via `POST /api/v1/calls/:id/invitation/respond`, and hosts can remove participants via `POST /api/v1/calls/:id/participants/:userId/remove` (evicting from LiveKit, bumping `keyEpoch`, broadcasting `call:key:rotated`, and blocking removed users from fetching future keys).

## Mandatory Active-Call Participant Addition (P2P → SFU Transition)
1. **User A** and **User B** are connected in a 1-on-1 P2P WebRTC call.
2. **User A** clicks **Add Participant** (`AudioCallModal.tsx`) and selects **User C** (verified as an accepted friend).
3. Client calls `POST /api/v1/calls/:id/escalate` with `{ inviteeUserIds: [userCId] }`.
4. Backend atomically upgrades the `CallSession` from `P2P` to `SFU_GROUP`, increments `keyEpoch`, assigns `roomName`, adds User C as `INVITED`, and records `CallEvent` (`CALL_ESCALATED_TO_SFU`).
5. Backend emits `call:escalated` to User A and User B and `call:participant:invited` to User C.
6. User A and User B connect to the LiveKit room **while their P2P connection stays alive**; only once LiveKit connects and publishes mic audio does `cleanupP2POnly()` close the legacy `RTCPeerConnection`. User C accepts and joins the exact same room seamlessly.
7. Any joined participant may leave without ending the shared room. The initiator ends the room for all participants; the server emits end events using both the session ID and any linked call-record IDs so clients that began in P2P terminate their matching call state.
