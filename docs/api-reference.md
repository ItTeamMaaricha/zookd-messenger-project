# Zookd Messenger — REST API Reference (`/api/v1`)

Interactive OpenAPI docs are also served at `GET /api-docs`, and Prometheus metrics at `GET /metrics`.

## Authentication (`/auth`)
- `POST /auth/send-otp` — Send 6-digit OTP (`AUTH` | `RESET_PASSWORD`)
- `POST /auth/register` — Verify OTP & set Argon2id password
- `POST /auth/login` — Phone + password login
- `POST /auth/reset-password` — OTP-verified password reset
- `POST /auth/firebase-verify` — Exchange Firebase `idToken` for Zookd JWTs
- `POST /auth/refresh`, `POST /auth/logout`, `POST /auth/logout-all`
- `ALL /auth/seed-demo-accounts` — Idempotent demo data seeder

## Devices & E2EE Keys (`/devices`)
- `GET /devices` — List current user's linked devices & OTK counts
- `POST /devices/register` — Register/update device identity & prekey bundle
- `POST /devices/:deviceId/prekeys` — Replenish OTKs / rotate signed prekey
- `DELETE /devices/:deviceId` — Revoke device
- `GET /devices/user/:userId/bundles` — Atomically fetch/consume peer prekey bundles
- `GET /devices/conversation/:conversationId/bundles` — Fetch bundles for all chat participants

## Users, Friends, Groups & Archive
- `GET /users/me`, `PATCH /users/me/profile`, `PATCH /users/me/appearance` (`themeMode`, `primaryColor`), `GET /users/search`, `POST /users/me/push-token`
- `GET /friends`, `POST /friends/requests`, `POST /friends/requests/:id/accept`, `POST /friends/requests/:id/reject`, `DELETE /friends/requests/:id`, `DELETE /friends/:friendId`
- `GET /conversations`, `GET /conversations/:id`, `POST /conversations/private`, `GET /conversations/:id/messages`
- `POST /groups`, `POST /groups/:id/members`, `DELETE /groups/:id/members/:memberId`, `POST /groups/:id/leave`
- `GET /archive`, `POST /archive/:conversationId`, `DELETE /archive/:conversationId`

## Messages & Media (`/messages`, `/media`)
- `POST /messages` — Send plaintext or E2EE `envelopes` message
- `PATCH /messages/:id` — Edit **text-only** (`TEXT` without attachments) messages within 15 minutes
- `DELETE /messages/:id?deleteForEveryone=true|false`
- `POST /messages/:id/reactions`, `POST /messages/:id/pin`, `POST /messages/:id/star`
- `POST /media/upload` (up to 50 MB encrypted/unencrypted), `POST /media/presign-upload`, `GET /media/:id/download-url`

## Calls (`/calls`), Admin (`/admin`) & Account Deletion (`/account-deletion`)
- `GET /calls/ice-servers` — STUN/TURN config
- `GET /calls/settings`, `PATCH /calls/settings` — Per-user call privacy (`allowCallsFrom`, `allowGroupInvites`, `lowDataMode`)
- `POST /calls` — Idempotent (`clientRequestId`) 1-on-1 P2P audio/video call initiation (`callType`: `'AUDIO' | 'VIDEO'`, with `CallSetting` privacy gate)
- `POST /calls/group` — Start LiveKit SFU group audio/video conference (`callType`: `'AUDIO' | 'VIDEO'`)
- `POST /calls/:id/upgrade-video` — Upgrade an ongoing audio call to `VIDEO` across participants
- `POST /calls/:id/escalate` — Upgrade active P2P call $\rightarrow$ SFU group call & rotate `keyEpoch`
- `POST /calls/:id/invite` — Invite friend to active call
- `POST /calls/:id/token`, `POST /calls/:id/join-token` — Mint short-lived (`LIVEKIT_TOKEN_TTL_SECONDS`) device-scoped LiveKit room JWT (or `WEBRTC_MESH` fallback)
- `GET /calls/:id` — Fetch authoritative call record / session state
- `POST /calls/:id/accept`, `POST /calls/:id/reject`, `POST /calls/:id/cancel`, `POST /calls/:id/end` — Dedicated authoritative lifecycle endpoints (with atomic `acceptedDeviceId` accept claim)
- `POST /calls/:id/participants/:userId/remove` — Host/moderator participant removal with LiveKit eviction & `keyEpoch` bump
- `POST /calls/:id/keys`, `GET /calls/:id/keys` — Publish & retrieve per-device X3DH encrypted `CallKeyEnvelope` media keys for the current `keyEpoch`
- `POST /calls/:id/respond` — Persist and emit idempotent 1-on-1 `ACCEPT` / `REJECT` response
- `POST /calls/:id/invitation/respond` — Accept or reject a group-call invitation
- `PATCH /calls/:id/state`, `GET /calls/history`
- `GET /calls/active` — Authoritative ongoing call / SFU reconciliation for reopen & network reconnect

## Notifications (`/notifications`)
- `GET /notifications` — Cursor-paginated Notification Center items + unread count (`unreadOnly`, `category`)
- `PATCH /notifications/:id/read`, `POST /notifications/read-all` — Read tracking with real-time socket sync
- `DELETE /notifications/:id`, `DELETE /notifications` — Delete single notification or clear history
- `POST /notifications/:id/ack` — Client `DELIVERED` / `OPENED` telemetry into `NotificationDeliveryLog`
- `GET /notifications/preferences`, `PATCH /notifications/preferences` — Per-category enablement, sound, vibration, preview & lock-screen privacy
- `POST /notifications/tokens`, `DELETE /notifications/tokens` — Multi-device Expo/FCM/APNs push token registration & logout deactivation
- `POST /admin/notifications/broadcast` — Broadcast `SYSTEM_ANNOUNCEMENT` notifications
- `GET /admin/notifications/deliveries?limit=100` — RBAC-protected delivery/device diagnostics (`system:read`); token secrets are excluded
- `PATCH /admin/users/:id/friend-limit` — Update user's custom `maxFriends` capacity (default `100`, `users:limit` permission)
- `GET /admin/otps` — List generated OTP codes, status (`ACTIVE`/`USED`/`EXPIRED`/`SUPERSEDED`), purpose, and associated user identity (`otps:read`)
- `POST /account-deletion/request`, `POST /account-deletion/confirm`, `GET /account-deletion/status/:jobId`

### App Releases & Android Self-Update (F-Droid OTA)
- `GET /releases/apk`: Fetch latest published Android APK release metadata (`versionName`, `versionCode`, `features`, `fixes`, `releaseNotes`, `sha256`, `fileSizeLabel`, `downloadUrl`).
- `GET /releases/apk/check?versionCode=<int>`: Compare installed Android `versionCode` against the latest published Neon `AppRelease` record.
- `GET /releases/apk/history`: List published Android builds ordered newest first.
- `GET /releases/apk/download?releaseId=&versionCode=&format=json`: Issues a `302` redirect to a 1-hour presigned Neon Object Storage APK URL (or returns `{ downloadUrl, sha256, ... }` JSON when `format=json`).
- `GET /admin/releases`, `POST /admin/releases/presign`, `POST /admin/releases`, `DELETE /admin/releases/:id`: Admin release publishing (`releases:manage`), presigned Neon Storage APK uploads, real-time `app:update_available` Socket.IO emission, and `APP_UPDATE` push/in-app notifications.
