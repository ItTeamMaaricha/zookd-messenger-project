# Audio Calling System for the Existing React Native Messaging App
## Complete technical documentation + available conversation record

**Prepared:** 19 December 2026  
**Scope:** Android-first, audio-only, one-to-one and group calling, end-to-end encrypted, using an existing Expo React Native messaging app, Express backend, and existing messaging E2EE.

> **Source and transcript note:** This package combines (A) the complete technical plan retained in the conversation context and (B) a conversation-record section. The full verbatim message-by-message history and original image binaries from earlier turns were not available to the document generator. Therefore, the transcript section is a faithful structured record of the requirements and decisions available, not a claim of byte-for-byte reproduction. No unavailable images have been fabricated; image placeholders identify where original screenshots would belong if supplied.

---

# Part A — Complete technical implementation guide

## 1. Product requirements and decisions

The requested feature is a reliable calling system inside an existing React Native messaging app.

| Area | Decision / requirement |
|---|---|
| Mobile | Expo React Native |
| Backend | Existing Express.js backend |
| Existing messaging | Preserve existing messaging and E2EE implementation |
| Platform priority | Android first |
| Media | Audio only |
| Call types | One-to-one and group calls in the first release |
| Encryption | End-to-end encrypted audio |
| Calling permissions | Contacts-only by default |
| Network | Adaptive quality; prioritize reliability on slow/unstable connections |
| Media transport | LiveKit SFU |
| Native Android call UI | React Native CallKeep / Android Telecom integration, or a custom AndroidX Core-Telecom/Kotlin implementation |
| Database | Extend the existing database; exact ORM/schema to be confirmed |
| Push | FCM incoming-call notifications; existing setup to be inspected |

### Core design principles

- Preserve the existing authentication, contacts, device registration, push, and E2EE systems where possible.
- Do not create a parallel media stack or duplicate signaling implementation.
- Separate application call state from media connection state.
- Do not allow media to connect until call-key setup succeeds.
- Make accept, reject, cancel, leave, and end operations idempotent.
- Treat each registered device as a separate cryptographic endpoint.
- Test background, cold-start, network handover, and constrained-network behavior on physical Android devices.

## 2. Recommended architecture

### 2.1 Main components

1. **React Native application**
   - Call screens, controls, participant list, call state, and recovery UX.
   - LiveKit client for audio media.
   - CallKeep for native Android call presentation and Telecom integration.
   - FCM handling for incoming-call notification.
   - Existing app E2EE infrastructure reused for call-key distribution.

2. **Express backend**
   - Authenticated call lifecycle APIs.
   - Contacts/privacy authorization.
   - LiveKit room and token creation.
   - Call participant and call-history management.
   - Encrypted call-key envelope coordination.
   - Push notifications and application-level real-time events.

3. **LiveKit SFU**
   - Audio media routing for direct and group calls.
   - WebRTC transport and congestion control.
   - TURN fallback for restrictive networks.
   - LiveKit E2EE media encryption enabled on clients.

4. **PostgreSQL (or the project's existing database)**
   - Call records, participants, events, settings, and key-epoch metadata.
   - No plaintext call keys.

5. **FCM**
   - Incoming-call wake/notification signal only.
   - Never carries media keys, room tokens, or private call data.

### 2.2 High-level flow

```text
Caller app
   |
   | authenticated create-call request
   v
Express API ---- checks contacts, blocks, privacy, group membership
   |
   | creates call + LiveKit room/token
   v
Call database
   |
   | incoming-call notification
   v
FCM ----> Recipient Android app / native call UI
                    |
                    | accept
                    v
              Express API
                    |
                    | authorize participant + issue short-lived token
                    v
              LiveKit room
                    |
                    | encrypted audio tracks
                    v
              Caller and recipient(s)
```

Application events can be delivered through the existing Socket.IO layer if present. LiveKit should own WebRTC media signaling; do not build a second SDP/ICE signaling system beside it.

## 3. Mobile dependencies and Expo setup

### 3.1 Suggested packages

Verify versions against the actual Expo SDK and React Native version before installing.

```bash
npx expo install expo-dev-client

npm install @livekit/react-native \
  @livekit/react-native-expo-plugin \
  @livekit/react-native-webrtc \
  livekit-client

npm install react-native-callkeep

npx expo install @react-native-firebase/app \
  @react-native-firebase/messaging
```

Run compatibility checks:

```bash
npx expo install --check
```

Do not add a separate `react-native-webrtc` media stack alongside LiveKit. LiveKit uses its own React Native WebRTC integration.

### 3.2 Expo Go is not sufficient

Use an Expo development build / EAS build. Calling requires native modules, Android Telecom integration, Firebase native messaging, and potentially custom Kotlin code. Expo Go does not provide the required native integration.

### 3.3 Expo configuration

- Merge the required plugins into the existing `app.config.ts` or `app.json`.
- Do not overwrite the current project configuration.
- Use Expo config plugins and Continuous Native Generation (CNG) where possible.
- Avoid hand-editing generated native files unless the change is represented by a config plugin.
- Add custom Kotlin code only for functionality not supplied by the selected native calling integration.

Example development commands:

```bash
npx expo prebuild --platform android
npx expo run:android
```

Or build an EAS development profile.

### 3.4 LiveKit initialization

Register LiveKit globals once in the app entry point, before creating rooms:

```ts
import { registerGlobals } from '@livekit/react-native';

registerGlobals();
```

Follow the installed LiveKit SDK's audio-session lifecycle guidance. Start and stop audio sessions at the appropriate lifecycle boundaries; avoid creating competing audio sessions.

## 4. Native Android incoming-call experience

### 4.1 Choose one Telecom owner

Recommended initial approach: use `react-native-callkeep` for native incoming/ongoing call UI and Android Telecom integration.

Alternative: implement AndroidX Core-Telecom directly in Kotlin if the app needs deeper custom native behavior.

Do not let CallKeep and a custom `ConnectionService` both own the same call. This can cause duplicate UI, competing audio focus, and inconsistent call state.

### 4.2 Responsibility boundaries

| Component | Responsibility |
|---|---|
| CallKeep / Android Telecom | Native incoming and ongoing call UI, answer/end actions, call lifecycle integration |
| LiveKit | Audio media connection, tracks, transport, reconnection |
| Express backend | Authoritative call state, authorization, tokens, participants |
| Kotlin module | Only additional native audio/lifecycle functions not covered by CallKeep/LiveKit |

Map the native CallKeep UUID to the backend call ID. Make answer and end callbacks idempotent because events may be delivered more than once.

### 4.3 Android permissions and policy

Potential permissions and declarations include:

- `RECORD_AUDIO`
- `POST_NOTIFICATIONS`
- `FOREGROUND_SERVICE`
- `FOREGROUND_SERVICE_MICROPHONE`
- Potentially `FOREGROUND_SERVICE_PHONE_CALL`
- Telecom-related service declarations and permissions required by the selected integration

Do not blindly paste all declarations. The exact requirements depend on Android target SDK, the Telecom approach, and plugin-generated configuration.

Important considerations:

- Android 14+ has stricter foreground-service type and background-start restrictions.
- Full-screen intent use is policy-controlled and must be justified by the app's calling use case.
- Notification permission may be denied.
- Test with the actual target SDK and physical devices.
- A force-stopped app may not receive or process FCM in the same way as a normally backgrounded or process-killed app. Do not promise incoming-call availability after force-stop.

### 4.4 Incoming-call sequence

1. Caller requests a call through Express.
2. Backend authorizes the caller and recipient.
3. Backend creates the call and sends a minimal FCM data message.
4. Recipient app/native integration receives the push and presents native call UI.
5. On answer, app fetches authoritative call state from backend.
6. Backend verifies the call is still ringing and the recipient is eligible.
7. Backend marks acceptance atomically and returns the appropriate call details.
8. Clients complete call-key exchange and install keys.
9. Backend issues a short-lived LiveKit room token.
10. LiveKit media connects and the app reports media state.
11. On end/reject/cancel, both application state and native UI are reconciled.

Do not depend only on in-memory JavaScript state or a persistent JS socket for cold-start recovery. Reconcile pending calls from the backend after app startup.

## 5. Backend design

Suggested module structure; adapt it to the existing repository conventions.

```text
backend/src/modules/calling/
├── calling.routes.ts
├── calling.controller.ts
├── calling.validation.ts
├── services/
│   ├── call.service.ts
│   ├── call-permission.service.ts
│   ├── livekit-token.service.ts
│   ├── call-notification.service.ts
│   ├── call-key.service.ts
│   ├── call-participant.service.ts
│   └── call-recovery.service.ts
├── gateways/
│   └── calling.gateway.ts
├── jobs/
│   ├── expire-ringing-calls.job.ts
│   ├── cleanup-call-rooms.job.ts
│   └── reconcile-call-status.job.ts
└── types/
    └── calling.types.ts

backend/src/infrastructure/livekit/
├── livekit.client.ts
└── livekit.config.ts
```

Do not duplicate existing authentication, contacts, device registration, E2EE, or push services. Integrate with them.

### 5.1 Suggested API endpoints

| Method | Endpoint | Purpose |
|---|---|---|
| POST | `/api/calls` | Create direct call |
| POST | `/api/calls/group` | Create group call |
| GET | `/api/calls/:id` | Get authoritative call state |
| POST | `/api/calls/:id/accept` | Accept call |
| POST | `/api/calls/:id/reject` | Reject call |
| POST | `/api/calls/:id/cancel` | Caller cancels ringing call |
| POST | `/api/calls/:id/end` | End call / leave call according to role |
| POST | `/api/calls/:id/join-token` | Request short-lived LiveKit token |
| POST | `/api/calls/:id/invite` | Invite eligible participant |
| POST | `/api/calls/:id/participants/:userId/remove` | Remove participant |
| GET | `/api/calls/history` | Call history |
| POST/GET | `/api/calls/:id/keys` | Submit/retrieve encrypted key envelopes |
| POST | `/api/call-devices/register` | Only if existing device registration cannot be reused |

Every endpoint must authenticate and authorize the caller. Apply validation, rate limiting, membership checks, privacy rules, and room-capacity checks.

### 5.2 Example request shapes

Direct call:

```json
{
  "recipientId": "user-id",
  "clientRequestId": "unique-client-request-id"
}
```

Group call should use an existing `conversationId` and derive eligible members from server-side group membership. Do not trust an arbitrary client-supplied list of participant user IDs.

Token request:

```json
{
  "callId": "call-uuid",
  "deviceId": "registered-device-id"
}
```

Example token response:

```json
{
  "serverUrl": "wss://livekit.example.com",
  "token": "short-lived-room-token",
  "roomName": "call-room-name",
  "expiresAt": "ISO-8601 timestamp"
}
```

Never expose the LiveKit API secret to the mobile app.

### 5.3 Application-level socket events

If Socket.IO already exists, use it for call lifecycle notifications:

- `call:incoming`
- `call:accepted`
- `call:rejected`
- `call:cancelled`
- `call:participant-joined`
- `call:participant-left`
- `call:participant-removed`
- `call:reconnecting`
- `call:recovered`
- `call:ended`

Authenticate and authorize every event. Do not duplicate LiveKit's SDP/ICE/media signaling.

## 6. Database design

The exact migration depends on the project's ORM and existing schema. The following is a logical schema, not a ready-to-run migration.

### 6.1 `calls`

Suggested columns:

- `id` UUID primary key
- `room_name` unique
- `type` (`direct`, `group`)
- `status`
- `created_by`
- `max_participants`
- `created_at`
- `started_at`
- `ended_at`
- `expires_at`

### 6.2 `call_participants`

Suggested columns:

- `id`
- `call_id`
- `user_id`
- `role` (`host`, `moderator`, `participant`)
- `status` (`invited`, `ringing`, `accepted`, `joined`, `left`, `rejected`, `missed`)
- `joined_at`
- `left_at`

Suggested uniqueness: `(call_id, user_id)` where one row per user is sufficient. If multiple devices per user can join independently, model participant devices separately.

### 6.3 Additional tables

- `call_events`: audit/event history; metadata JSONB.
- `call_settings`: per-user incoming-call and group-invite preferences.
- `call_key_epochs`: key epoch and protocol metadata only; no secret material.
- `call_devices`: only if the existing device registration model cannot support the required functionality.

Use foreign keys to existing users, groups, and contacts. Suggested indexes:

- participant lookup by `(user_id, created_at)`
- call expiry by `(status, expires_at)`
- call participants by `call_id`

### 6.4 Concurrency and group behavior

- Accept a direct call in an atomic transaction.
- Use idempotency keys and concurrency control so two recipient devices cannot both win an incompatible accept race.
- Track group participant state independently.
- One participant leaving must not end the entire group call.
- Use the existing contact relationship and block model. “Contacts-only” should mean an accepted in-app contact relationship, not simply a phonebook entry.
- Validate group membership, invite permissions, blocks, and privacy settings on the server.

## 7. End-to-end encryption design

This is a security-critical area. Do not invent a new cryptographic protocol.

### 7.1 Key separation

- Reuse existing device identity keys and secure key-distribution mechanisms where appropriate.
- Do **not** reuse message encryption keys for audio.
- Generate fresh random call keys, separate for every call.
- Treat each registered device as a distinct cryptographic endpoint.
- Encrypt key envelopes separately for each authorized participant device.
- Install keys locally into the LiveKit E2EE key provider.

### 7.2 Group key rotation

Rotate the group media key when:

- A participant joins.
- A participant leaves.
- A participant is removed.
- A device is revoked.
- Group membership or authorization changes.

Removed participants must not receive future key epochs.

Evaluate a maintained Messaging Layer Security (MLS) implementation for group key management. Do not design a bespoke group key protocol.

### 7.3 Backend data boundary

Backend may store:

- Public-key/device identifiers.
- Call ID and key epoch metadata.
- Encrypted key envelopes.
- Protocol/version metadata.

Backend must never store plaintext call keys.

Never put keys in:

- FCM payloads.
- LiveKit room tokens.
- URLs or query strings.
- Logs or crash reports.
- Redux/Zustand or general application state.
- General-purpose persistent storage without a vetted secure design.

### 7.4 Fail-closed behavior

If key exchange, verification, or installation fails, do not permit media join. Never silently fall back to plaintext.

LiveKit E2EE encrypts media, but LiveKit does not itself manage or distribute the keys. Also, media E2EE does not automatically hide all signaling/control information or metadata from the backend/SFU.

Before production, verify compatibility between the existing messaging E2EE system and LiveKit's E2EE key-provider APIs.

## 8. LiveKit deployment

### 8.1 Initial topology

- Self-host LiveKit SFU.
- Use TLS/WSS.
- Prefer UDP when available.
- Provide TCP/TLS fallback and TURN for restrictive networks.
- Start with embedded LiveKit TURN where suitable; add separate Coturn only if testing shows it is needed.
- Use Redis for multi-node coordination.
- Deploy close to the initial user population and expand based on measured latency and concurrency.

### 8.2 Illustrative configuration only

Validate all keys and values against the exact LiveKit server version before deployment.

```yaml
port: 7880
rtc:
  tcp_port: 7881
  port_range_start: 50000
  port_range_end: 60000
  use_external_ip: true
redis:
  address: redis:6379
turn:
  enabled: true
  domain: turn.example.com
  tls_port: 5349
```

### 8.3 Backend environment variables

```env
LIVEKIT_URL=wss://livekit.example.com
LIVEKIT_API_KEY=replace-with-secret
LIVEKIT_API_SECRET=replace-with-secret
LIVEKIT_DEFAULT_MAX_PARTICIPANTS=8
LIVEKIT_TOKEN_TTL_SECONDS=900
CALL_RING_TIMEOUT_SECONDS=45
```

Keep secrets in a server-side secret manager or protected environment. Never bundle them into the app.

A single LiveKit node is not high availability. Bandwidth, TURN, hosting, and operational costs still apply even when using open-source LiveKit.

## 9. Call state and recovery

### 9.1 Separate application and media state

Application state:

- `ringing`
- `accepted`
- `active`
- `ended`
- `cancelled`
- `missed`
- `failed`

Media state:

- `connecting`
- `connected`
- `reconnecting`
- `disconnected`
- `failed`

Do not mark the call active merely because Socket.IO is connected. Confirm media connection and audio track state.

### 9.2 Recovery behavior

- Preserve the same call ID and room during temporary network loss.
- Allow the SDK to reconnect and use supported ICE restart/alternate route behavior.
- Do not create a new room for a transient failure.
- Recover each group participant independently.
- A participant's network failure should not terminate healthy group participants.
- Reconcile stale call state after cold start and duplicate push delivery.

Example product policy to validate with real tests:

| Elapsed interruption | Suggested behavior |
|---|---|
| 0–3 seconds | Detect and show brief reconnect state |
| 3–8 seconds | Attempt normal media recovery |
| 8–15 seconds | Try supported alternate route/fallback |
| 15–30 seconds | Keep UI in reconnecting state |
| Beyond 30 seconds | Mark participant interrupted/disconnected; do not terminate healthy group members |

These are starting UX thresholds, not guaranteed SDK timings.

## 10. Adaptive audio quality

Use Opus and WebRTC/LiveKit's native congestion control. Do not fight native congestion control with a custom bitrate controller.

Potential techniques, subject to platform/SDK support:

- Discontinuous transmission (DTX).
- Packet-loss concealment (PLC).
- Forward error correction (FEC).
- Adaptive bitrate and congestion control.
- Network route fallback via TURN/TCP/TLS.
- Data-saver preference where supported.

Initial audio bitrate targets for testing may be approximately 8–16 kbps for low-bandwidth conditions and 16–24 kbps for moderate conditions. These are not guarantees; total traffic includes protocol overhead.

### 10.1 Suggested telemetry thresholds

Monitor RTT, jitter, packet loss, bitrate, jitter-buffer delay, and ICE state every 2–3 seconds; evaluate rolling windows around 10 seconds.

| Metric | Good | Degraded | Critical |
|---|---:|---:|---:|
| RTT | under 150 ms | 150–300 ms | over 300 ms |
| Jitter | under 30 ms | 30–60 ms | over 60 ms |
| Packet loss | under 1% | 1–5% | over 5% |

Use rolling averages and hysteresis to avoid oscillating quality indicators. Tune thresholds using field data.

TURN improves reachability through restrictive networks; it does not create additional available bandwidth.

## 11. Suggested mobile project structure

```text
mobile/
├── app.config.ts
├── plugins/
│   └── withCallingAndroid.ts
├── src/
│   ├── lib/livekit/
│   │   ├── register.ts
│   │   └── livekit.config.ts
│   ├── features/calling/
│   │   ├── api/
│   │   │   ├── calls.api.ts
│   │   │   ├── call-devices.api.ts
│   │   │   └── call-keys.api.ts
│   │   ├── components/
│   │   │   ├── IncomingCallScreen.tsx
│   │   │   ├── OutgoingCallScreen.tsx
│   │   │   ├── ActiveCallScreen.tsx
│   │   │   ├── GroupCallScreen.tsx
│   │   │   ├── CallControls.tsx
│   │   │   ├── ParticipantList.tsx
│   │   │   ├── CallTimer.tsx
│   │   │   └── ConnectionQuality.tsx
│   │   ├── hooks/
│   │   │   ├── useCall.ts
│   │   │   ├── useIncomingCall.ts
│   │   │   ├── useCallControls.ts
│   │   │   ├── useCallParticipants.ts
│   │   │   └── useCallQuality.ts
│   │   ├── services/
│   │   │   ├── call.service.ts
│   │   │   ├── livekit.service.ts
│   │   │   ├── callkeep.service.ts
│   │   │   ├── call-notification.service.ts
│   │   │   ├── call-encryption.service.ts
│   │   │   └── call-recovery.service.ts
│   │   ├── state/calling.store.ts
│   │   ├── types/calling.types.ts
│   │   └── utils/
│   │       ├── call-state.ts
│   │       ├── network-quality.ts
│   │       └── call-errors.ts
│   └── services/push/
│       ├── fcm.service.ts
│       └── fcm-background.ts
└── android/.../calling/
    ├── CallingAudioModule.kt
    └── CallingAudioPackage.kt
```

Kotlin files are optional and should only exist if the selected native integration does not cover the required functionality.

## 12. Testing and release checklist

Test on physical devices, multiple Android versions and manufacturers, and at least two different networks.

### Functional tests

- Direct call setup and teardown.
- Group calls with the initial configured limit (suggested starting limit: around 8, subject to load testing).
- Participant invite, leave, removal, and rejoin.
- Simultaneous accept from two recipient devices.
- Call history and missed-call handling.
- Duplicate FCM and socket events.
- Call cancel racing with accept.
- Idempotent end/reject/leave behavior.

### Android lifecycle tests

- Screen locked.
- App backgrounded.
- Process killed.
- Force-stopped caveat documented.
- Notification permission denied.
- Battery optimization enabled.
- Delayed and duplicate FCM.
- Microphone permission denied.
- Bluetooth and wired headset.
- SIM/cellular call interruption.
- Audio focus and route changes.

### Network tests

- Wi-Fi to mobile handover.
- Slow bandwidth around 64/128 kbps.
- 200 ms latency.
- 5% and 10% packet loss.
- 100–500 ms jitter.
- Five-second network outage.
- UDP blocked; verify TURN TCP/TLS fallback.
- Long-duration calls and repeated reconnects.

### E2EE tests

- No key means no media join.
- Verify each device receives only its authorized envelope.
- Key rotation on join, leave, removal, and device revocation.
- Removed participant cannot decrypt future media.
- No plaintext key in logs, FCM, tokens, app state, or database.
- Test multi-device behavior and identity verification.

### Metrics

Track:

- Call setup time.
- Time to first audio.
- Connection and drop/failure rates.
- Reconnection success.
- Packet loss, RTT, jitter.
- TURN usage.
- Battery and crash rates.

Never log audio content or cryptographic keys.

## 13. Implementation prerequisites — inspect the real project first

Exact migrations, package versions, plugin config, and code cannot be safely finalized without these files:

1. Mobile `package.json` (Expo SDK and React Native versions).
2. Backend `package.json`.
3. `app.json` or `app.config.ts`.
4. Existing ORM schema/migrations (for example `schema.prisma` or SQL).
5. Existing E2EE implementation and key-management services.
6. Existing contact relationship, device registration, and FCM/push services.

Once those are available, adapt the plan to the actual repository instead of inventing model names, package versions, or migrations.

---

# Part B — Available conversation record

## B1. User's requested outcome

The user asked for a complete implementation plan for adding a WhatsApp/Snapchat-style native incoming-call experience and reliable audio calling to an existing React Native messaging app.

The requested feature set, as retained in the conversation context:

- Expo React Native mobile app.
- Existing Express backend.
- Existing messaging E2EE.
- Android-first implementation.
- Audio calling only.
- Direct and group calls in the first release.
- End-to-end encrypted media.
- Contacts-only calling by default.
- Adaptive audio quality.
- Strong resilience on slow and unstable networks.

## B2. Decisions and recommendations recorded

1. Use LiveKit SFU for one-to-one and group media.
2. Use LiveKit React Native packages; do not add a second independent WebRTC stack.
3. Use Expo development builds/EAS rather than Expo Go.
4. Use CallKeep or a custom AndroidX Core-Telecom implementation, but not two competing Telecom owners.
5. Use FCM for incoming-call notification, not media signaling or key transport.
6. Keep call lifecycle, privacy checks, token issuance, and key-envelope coordination in Express.
7. Extend the existing database, reusing existing users, groups, contacts, devices, and push models.
8. Use existing Socket.IO only for app-level call lifecycle events if it is already present.
9. Keep LiveKit responsible for media signaling and transport.
10. Enable LiveKit E2EE and separately implement secure call-key management.
11. Rotate group keys when membership changes.
12. Fail closed if call-key setup fails.
13. Use native WebRTC congestion control and telemetry-driven quality indicators.
14. Preserve call IDs and rooms during transient reconnects.
15. Validate Android lifecycle and network behavior on real devices.

## B3. Technical topics covered in the retained discussion

- Architecture and responsibility boundaries.
- Suggested Expo dependencies and native build requirements.
- Android Telecom / CallKeep integration.
- FCM incoming-call flow and cold-start recovery.
- Backend module structure and REST endpoints.
- Socket.IO event names.
- Logical PostgreSQL schema additions.
- Atomic accept and idempotency.
- Contact-only authorization.
- E2EE key separation, envelopes, group rotation, MLS evaluation, and fail-closed behavior.
- LiveKit server deployment, TURN, Redis, and environment variables.
- Application and media state machines.
- Adaptive audio quality and network thresholds.
- Mobile folder structure.
- Testing checklist and release metrics.
- Required source files for repository-specific implementation.

## B4. Image and attachment record

No original image file or screenshot from the earlier calling discussion was available to this document-generation step. Therefore, no image has been embedded or recreated. If the original screenshots are uploaded again, they can be inserted into both the Markdown and PDF editions.

## B5. Transcript fidelity note

This section records the available user requirements and the technical decisions preserved from the conversation context. It is not a verbatim export of every historical message. Exact message timestamps, full original wording, and unavailable attachments cannot be reconstructed reliably from the retained summary alone.

---

# Appendix — Key implementation cautions

- Do not expose LiveKit API secrets in the mobile app.
- Do not put call keys in FCM payloads, URLs, logs, or general app state.
- Do not mark a call active based only on a socket connection.
- Do not let a group participant leaving terminate the entire group call.
- Do not assume FCM delivery is guaranteed.
- Do not promise incoming-call delivery after Android force-stop.
- Do not blindly copy Android permissions without checking target SDK and plugin requirements.
- Do not deploy the illustrative LiveKit configuration without checking the server version and firewall/network setup.
- Do not finalize migrations or dependency versions before inspecting the existing repository.
