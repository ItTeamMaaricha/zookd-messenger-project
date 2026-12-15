# Messaging Architecture & Features

## Supported Messaging Capabilities
- **1-on-1 & Group E2EE**: X3DH + Double Ratchet for 1-on-1 and Sender Keys + pairwise distribution for groups (`<= 200` members, friends-only).
- **Friend-Request Message Flow & Editable Friend Limits**:
  - Strangers without an accepted `Friendship` or `PENDING` `FriendRequest` cannot start a private chat or fetch prekey bundles.
  - When a sender adds a friend (`PENDING`), they can immediately click **Message** / **Add & Message** to open the 1-on-1 chat and send message(s). The conversation appears in real time for both participants (`Pending` badge for sender, `Request` badge + `Requests` filter chip for recipient).
  - Until the recipient clicks **Accept** inside the chat (or Requests tab), the recipient can read incoming message(s) and choose **Accept**, **Decline**, or **Block**, while **replying and audio calling remain blocked** on both API and UI.
  - Each user's `maxFriends` defaults to `100` (`MAX_FRIENDS_LIMIT = 100`) and is **editable per user by admins** (`PATCH /api/v1/admin/users/:id/friend-limit`). When `friendCount >= maxFriends`, users are blocked from adding new friends or messaging non-friends (existing accepted friends can always chat).
- **Idempotency**: Every message carries a `clientGeneratedId` checked before insert so Socket.IO/HTTP retries never duplicate messages.
- **Delivery, Read Receipts & Live Presence**: Real-time `SENT` (single grey tick), `DELIVERED` (double grey ticks via `message:delivered`), and `READ` (double blue ticks via `message:read`) statuses + per-participant `unreadCount` cleared automatically when opening or viewing an active chat, alongside live `user:online` / `user:offline` presence updates.
- **Rich Actions**:
  - **Reply** (`replyToId` with decrypted quote preview)
  - **Forward** (`forwardedFromId` re-encrypted for the target conversation, or preserving `plainAttachment` when peer lacks device keys)
  - **Edit** (`PATCH /api/v1/messages/:id` — **text-only messages** without attachments within 15 minutes; hover edit icon hides automatically once expired, backend broadcasts per-recipient E2EE `MESSAGE_EDITED` envelopes, and Web/Mobile decrypted caches key entries by `updatedAt` so edits appear immediately)
  - **Delete** (Single **Delete** `Trash2` action opening a unified **"Delete message?"** dialog offering **Delete for me** via `MessageDeletedForUser` and **Delete for everyone** within 24 hours, removing the legacy standalone `Hide` button)
  - **Reactions** (`POST /api/v1/messages/:id/reactions`, live `message:reaction` broadcast)
  - **Pin / Unpin** (`POST /api/v1/messages/:id/pin`, live `message:pinned` broadcast + top chat banner)
  - **Star / Unstar** (`POST /api/v1/messages/:id/star`)
  - **In-Chat Search & Non-Blocking Error Toasts**: Performed client-side over decrypted message payloads (`ChatWindow.tsx`) so the server never indexes plaintext, with inline error banners/toasts and automatic composer state reset on chat switches.
  - **Mobile Real-Time Sync**: `apps/mobile/app/chat/[id].tsx` handles live `message:new`, `message:edited`, `message:deleted`, delivery/read markers, and `(edited)` indicators.
  - **Call Minimization & Global Call Manager**: `MobileCallProvider` (`apps/mobile/lib/call-manager.tsx`) and Web `SocketProvider` maintain single-source-of-truth P2P WebRTC / LiveKit SFU sessions across screens; pressing Back or Minimize collapses the call into a persistent `MiniCallCard` floating overlay (with live status, `MM:SS` timer, mute toggle, tap-to-restore, and End button) instead of disconnecting audio.
  - **Call History & Response Recovery**: Mobile's Calls tab and Web's Calls destination share `GET /api/v1/calls/history`; the endpoint merges direct call records with SFU group sessions and rejected invitations. `GET /api/v1/calls/active` restores pending group invitations after reconnect, and `POST /api/v1/calls/:id/respond` is the authoritative idempotent 1-on-1 answer/decline path.
  - **Unified Notification System & Center**: `NotificationsService` (`backend/src/modules/notifications/`) persists `Notification` (with `dedupeKey` idempotency), `NotificationPreference`, multi-device `PushToken`, and `NotificationDeliveryLog` rows across calling, messaging, friend, group, security, and system events; Mobile (`expo-notifications` Android channels + `Accept`/`Decline` call action buttons + foreground `InAppNotificationBanner`) and Web (`NotificationContext` + `NotificationCenterModal` + `SettingsModal`) synchronize preferences, OS permission status, and read state in real time.
  - **Native Push Prerequisites**: Mobile uses Expo push tokens for background call alerts. EAS project ID and Expo push credentials must be configured for an installed native build; current code does not implement native CallKit/PushKit or Android Telecom call UI. Admin notification diagnostics show delivery status and device metadata without exposing token values.
