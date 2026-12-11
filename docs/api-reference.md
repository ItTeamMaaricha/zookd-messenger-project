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
- `POST /calls` — Initiate 1-on-1 P2P call
- `POST /calls/group` — Start LiveKit SFU group call
- `POST /calls/:id/escalate` — Upgrade active P2P call $\rightarrow$ SFU group call & invite friends
- `POST /calls/:id/invite` — Invite friend to active call
- `POST /calls/:id/token` — Mint LiveKit room JWT
- `PATCH /calls/:id/state`, `GET /calls/history`
- `PATCH /admin/users/:id/friend-limit` — Update user's custom `maxFriends` capacity (default `100`, `users:limit` permission)
- `GET /admin/otps` — List generated OTP codes, status (`ACTIVE`/`USED`/`EXPIRED`/`SUPERSEDED`), purpose, and associated user identity (`otps:read`)
- `POST /account-deletion/request`, `POST /account-deletion/confirm`, `GET /account-deletion/status/:jobId`
