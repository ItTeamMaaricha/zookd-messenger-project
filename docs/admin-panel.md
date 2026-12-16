# Zookd Messenger Admin Panel (`apps/admin`)

The Zookd Messenger Admin Panel is a standalone **Next.js 15 (App Router)** web application running on port **`3001`** (`pnpm dev:admin`), backed by `/api/v1/admin/*` and real-time Socket.IO log streaming (`admin:log`).

> **UI/UX Architecture & Component System**: Follow [`docs/ui-guidelines.md`](ui-guidelines.md) for all component architecture, CVA component variants, `<DataTable>`, `<FilterBar>`, `<Dialog>`/`<ConfirmDialog>`, `<StatusBadge>`, and `<AdminShell>` layout rules, and [`docs/theming.md`](theming.md) for centralized theme tokens.

## Multi-User & Multi-Role RBAC
Defined in `packages/shared/src/constants/admin.ts` (`ADMIN_ROLE_PERMISSIONS`) and enforced on both backend middleware (`requireAdminAuth`, `requireAdminPermission`) and frontend navigation:

| Role | Default Seeded Account (`Admin123!`) | Capabilities |
| :--- | :--- | :--- |
| `SUPER_ADMIN` | `admin@zookd.app` | Full platform control, permanent user deletion, admin team/role management, log buffer clearing, demo seeding |
| `ADMIN` | — | Manage users, groups, calls, media, E2EE devices, view logs & audits (cannot mutate admin team) |
| `MODERATOR` | `mod@zookd.app` | Suspend/unsuspend users, revoke sessions, moderate groups, force-end calls, view logs & audits |
| `SUPPORT` | `support@zookd.app` | Read-only user/chat/call/media/device diagnostics, revoke sessions/devices, view live debug logs |
| `AUDITOR` | `auditor@zookd.app` | Read-only access to Overview, Live Debug Logs, Admin Audit Trail, Zero-PII Deletion Audits, and System Config |

## Admin Modules
- **Dashboard Overview (`/`)**: Live KPIs (users, online/suspended, active OTPs, friendships, private/group chats, encrypted messages, P2P/SFU calls, E2EE devices & OTPKs, media storage footprint), runtime health, recent admin actions, recent errors, and a live generated OTP widget.
- **Messenger Users (`/users`)**: Search/filter users, inspect friend cap (`x/100`), sessions, E2EE devices, suspend/unsuspend, revoke sessions, or trigger Zero-PII Permanent Account Deletion.
- **OTP Monitor (`/otps`)**: Real-time visibility into all generated verification OTPs across account sign-up (`AUTH`), forgot/reset password (`RESET_PASSWORD`), and account deletion (`ACCOUNT_DELETION`), showing user display name/username (when linked), phone number, 6-digit OTP code with copy action, status (`ACTIVE`/`USED`/`EXPIRED`/`SUPERSEDED`), expiry countdown, and live Socket.IO `admin:otp` stream.
- **Subscriptions & Payment Proofs (`/subscriptions`)**: View New (`NONE`), Requested (`REQUESTED`), Active (`ACTIVE`), Expired (`EXPIRED`), and Disabled (`DISABLED`) users; activate plans for **1 Month**, **1 Year**, or a **Custom Date** with attached payment proof (image/PDF/doc); disable subscriptions immediately (locking messenger access in real time via `subscription:updated`); and inspect `SubscriptionHistory`.
- **Chats & Groups (`/conversations`)**: Inspect private & group metadata (server-blind E2EE), remove group members, or delete abusive conversations.
- **Voice Calls (`/calls`)**: Monitor WebRTC P2P & LiveKit SFU group calls and force-end active/stuck sessions.
- **Push Notifications (`/notifications`)**: Review active registered device counts and recent delivery attempts, provider/platform, recipient, status, and retry count. This uses `GET /api/v1/admin/notifications/deliveries` (`system:read`) and deliberately never returns raw push tokens.
- **Media Storage (`/media`)**: Inspect encrypted/plaintext `MediaObject`s, storage drivers, sizes, and delete objects.
- **E2EE Devices (`/devices`)**: Monitor `UserDevice` registration IDs, platforms, unused `OneTimePreKey` counts, and revoke compromised devices.
- **Live Debug Logs (`/logs`)**: Real-time Socket.IO stream of HTTP requests, Socket.IO events, calls, E2EE, auth, media, admin actions, and unhandled errors with level/category/text filtering, pause/resume, JSON export, and buffer clear.
- **Audit & Deletion (`/audit`)**: Persistent `AdminAuditLog` trail and zero-PII `AccountDeletionAudit` ledger.
- **Admin Team & Roles (`/admins`)**: Create admin accounts, assign/change roles, activate/deactivate accounts, and inspect the Role Permission Matrix.
- **App Releases (`/releases`)**: Publish new Android `.apk` builds directly to Neon Object Storage (via presigned S3 upload URLs or multipart fallback) alongside `versionName`, `versionCode`, features, bug fixes, mandatory flags, and SHA-256 verification; automatically notifies all users via `NotificationType.APP_UPDATE` and live Socket.IO `app:update_available` events.
- **System Config (`/settings`)**: Inspect masked runtime configuration, enforced limits (`100` friends, `200` group members, `15m` edit, `24h` delete), Prometheus `/metrics`, Swagger `/api-docs`, and trigger demo/admin account verification.
