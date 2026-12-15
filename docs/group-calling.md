# Group Voice Calling & Live Active-Call Escalation (LiveKit SFU)

## SFU Choice: LiveKit
Zookd Messenger uses **LiveKit** (`livekit-server-sdk` on backend + `livekit-client` on Web) rather than Mesh WebRTC so multi-party audio scales cleanly without $N(N-1)/2$ client uploads.

## Group Call Creation
1. From any group chat header, clicking the group call button calls `POST /api/v1/calls/group`.
2. Backend verifies conversation membership, creates a `CallSession` (`mode = SFU_GROUP`, unique `roomName`, random `e2eeKeySalt`), invites group members via `call:participant:invited` + wake-up push notifications, and mints scoped LiveKit JWTs via `POST /api/v1/calls/:id/token`.
3. Invitees can accept by joining the room or explicitly decline via `POST /api/v1/calls/:id/invitation/respond`. The pending invitation is recovered through `GET /api/v1/calls/active` if the client reconnects after missing the socket event. Joined/left sessions and rejected invitations appear in call history.

## Mandatory Active-Call Participant Addition (P2P → SFU Transition)
1. **User A** and **User B** are connected in a 1-on-1 P2P WebRTC call.
2. **User A** clicks **Add Participant** (`AudioCallModal.tsx`) and selects **User C** (verified as an accepted friend).
3. Client calls `POST /api/v1/calls/:id/escalate` with `{ inviteeUserIds: [userCId] }`.
4. Backend atomically upgrades the `CallSession` from `P2P` to `SFU_GROUP`, assigns `roomName` + `e2eeKeySalt`, adds User C as `INVITED`, and records `CallEvent` (`CALL_ESCALATED_TO_SFU`).
5. Backend emits `call:escalated` to User A and User B and `call:participant:invited` to User C.
6. User A and User B connect to the LiveKit room **while their P2P connection stays alive**; only once LiveKit connects and publishes mic audio does `cleanupP2POnly()` close the legacy `RTCPeerConnection`. User C accepts and joins the exact same room seamlessly.
7. Any joined participant may leave without ending the shared room. The initiator ends the room for all participants; the server emits end events using both the session ID and any linked call-record IDs so clients that began in P2P terminate their matching call state.
