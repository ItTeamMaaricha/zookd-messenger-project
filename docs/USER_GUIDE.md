# Zookd Messenger — User Guide & Manual

Welcome to **Zookd Messenger**, a modern, secure, and intuitive messaging platform engineered with authentic WhatsApp styling, End-to-End Encryption (X3DH + Double Ratchet + Group Sender Keys), AES-256-GCM encrypted media & voice messages, privacy-first connection rules, 1-on-1 P2P & LiveKit SFU group voice calling, and password + phone OTP authentication.

---

## 1. Getting Started & Account Security

### 1.1 Creating a New Account
1. Open **Zookd Messenger** on the Web or Mobile app.
2. Select your country from the searchable country code dropdown (over 200 countries supported with international dial codes).
3. Enter your phone number.
4. Click **Send Verification Code** (or **Get Instant Test Code** in demo/QA environments).
5. Enter the 6-digit SMS verification code received on your mobile device (powered by Google Firebase Phone Auth, or tap **Autofill Code** on the demo OTP banner when testing).
6. Enter your chosen **Password** (minimum 6 characters) and your optional **Display Name**.
7. Click **Create Account & Sign In**.

### 1.2 Signing In (Returning Users)
Zookd Messenger protects your account with password security so you do not have to wait for an SMS every time you log in:
1. Select your country code and enter your registered phone number.
2. Enter your account **Password**.
3. Click **Sign In** to open your WhatsApp-style chat workspace immediately.

### 1.3 Self-Service Password Reset
If you ever forget your password:
1. On the login screen, click **Forgot password?**.
2. Select your country code, enter your registered phone number, and click **Send Reset Code** (or **Get Instant Test Code** in QA mode).
3. Enter the 6-digit verification code sent to your phone.
4. Type and confirm your new password (minimum 6 characters).
5. Click **Reset Password & Sign In**. Your password is updated instantly and you are automatically signed in.

---

## 2. Privacy & The 100-Friend Connection Rule

Zookd Messenger is built on a **privacy-first, anti-spam philosophy**:
- **Maximum 100-Friend Limit**: Each user account is strictly limited to **100 close friends**. This prevents spam bots, unsolicited marketing messages, and mass harvesting.
- **Mutual Friendship Prerequisite (Facebook Model)**: Non-friends **cannot** send you private messages or call you. Private conversations can only begin once a friend request has been mutually accepted.

### How to Connect with Friends
1. Navigate to the **Friends** tab/modal.
2. Search for a friend using their unique `@username` or E.164 phone number.
3. Click **Add Friend** to send a friend request.
4. Once the recipient accepts your request in their **Requests** tab, both users can chat and voice-call each other immediately.

---

## 3. End-to-End Encryption, Messaging & Rich Features

### 3.1 Real-Time Messaging & E2EE Security
- Send instant messages with real-time WebSocket delivery (no page refresh or reopening chats required).
- View real-time **"typing..."** indicators, unread message counters, and online presence indicators.
- Messages are end-to-end encrypted before leaving your device using **X3DH + Double Ratchet** (1-on-1 chats) and **Group Sender Keys** (groups). The server stores `[Encrypted Message]` metadata and encrypted per-recipient device envelopes (`EncryptedMessageEnvelope`).
- **Safety Number Verification**: Open a friend's chat header **Safety Number / Encryption** panel to inspect the 60-digit verification fingerprint derived from both users' identity keys.

### 3.2 Message Delivery Status (Checkmarks)
- **Single Grey Tick (✓)**: Message transmitted and stored on the server.
- **Double Grey Ticks (✓✓)**: Message delivered to recipient's active device.
- **Double Blue Ticks (✓✓)**: Message opened and read by recipient (respects Read Receipts privacy setting).

### 3.3 Editing, Deleting, Reactions, Pinning, Starring & Search
- **Edit Message (Text-Only)**: Edit your sent **text** message within **15 minutes** (the Edit icon automatically hides once expired, re-encrypts envelopes in real time, and displays an `(edited)` label). Images, documents, audio, video, and voice notes cannot be edited after sending.
- **Delete Message**: Click the **Delete** (trash) icon on any message to open a confirmation dialog:
  - **Delete for me**: Removes the message from your own chat history only (available on any message).
  - **Delete for everyone**: Permanently erases the message content and envelopes for all participants (available on your own messages within a **24-hour window**).
- **Emoji Reactions**: React to messages with quick emoji picks or full emoji picker (`MessageReaction`).
- **Pin & Star Messages**: Pin important messages to the conversation header (`pinnedMessageId`) or bookmark personal favorites (`MessageStar`).
- **Forward & In-Chat Search**: Forward messages to other friend/group chats, and filter conversation messages instantaneously using in-chat search.

### 3.4 Encrypted Media, Documents & Voice Messages
- **Media & Document Sharing + Custom Modal Viewer**: Send images (`.png`, `.jpg`, `.webp`, etc.), videos (`.mp4`, `.mov`, `.webm`, `.mkv`, etc.), audio files (`.mp3`, `.wav`, `.m4a`, `.aac`, `.flac`, etc.), and documents (`.pdf`, `.csv`, `.json`, `.xlsx`, `.docx`, `.zip`, etc., up to **50 MB**) via the attachment picker (or drag-and-drop on Web) with live upload/download progress bars. Tapping/clicking any image, video, audio file, or document opens our **WhatsApp/Telegram-style in-app Modal Dialog Viewer**, providing image zoom/pan/90° rotation, custom scrubbable video controls, interactive audio waveform seekbars (`1x`/`1.5x`/`2x`), CSV data tables, line-numbered JSON/text readers, inline PDF viewer/inspector, message captions, and a bottom thumbnail gallery strip. When both participants have active E2EE device keys, payloads are encrypted client-side with **AES-256-GCM** before uploading (automatically falling back to standard secure media upload when a peer has not yet linked an E2EE device).
- **Voice Messages**: Record voice notes directly inside the chat composer using your microphone, lock hands-free recording or preview before sending, and play received voice notes inline with **`1x` / `1.5x` / `2x`** speed controls.

---

## 4. Group Chats

- **Create Groups**: Click **New Group**, set a group name/description, and select participants **from your accepted friends list**.
- **Member Limits**: Groups support up to **200 members**.
- **Admin Controls & Key Rotation**: Group creators hold Admin privileges to manage group rosters and roles. Adding or removing members triggers automatic **Group Sender Key rotation** (`GROUP_KEY_ROTATED`) for forward secrecy.

---

## 5. Voice & Video Calling (1-on-1 P2P & Group Conferencing)

- **1-on-1 Voice & Video Calling**: Open any accepted friend conversation and tap the **Phone** icon (voice) or **Video** icon (video) in the top-right chat header on Web or Mobile. You can also turn your camera on mid-call during a voice call to seamlessly upgrade to video without hanging up. Audio & video stream directly over WebRTC with STUN/TURN traversal.
- **Group Voice & Video Conferencing (`Add Person`)**: Start a group audio or video call from any group chat, or tap **Add** mid-call to escalate any 1-on-1 call into a multi-party conference (powered by **LiveKit SFU** with simulcast & `ExternalE2EEKeyProvider` when configured, or automatic **WebRTC Mesh** multi-party fallback otherwise).
- **In-Call Controls**:
  - **Mute & Camera**: Toggle microphone (`CALL_MUTE`) or camera (`CALL_MEDIA_STATE`), flip front/back cameras on Mobile, or switch cameras on Web.
  - **Screen Sharing (Web)**: Share your screen in 1-on-1 or group conferences via **Share Screen**.
  - **Audio Output / Speakerphone / Bluetooth**: Select output device on supported browsers (`setSinkId`) or switch between Earpiece, Speaker, Wired Headset, and Bluetooth on Android (`CallAudioBridge`), with an ongoing call foreground notification keeping call audio alive in the background (pausing camera safely if backgrounded).
  - **Quality, Privacy & Host Controls**: Live call duration counter, rolling RTT/packet-loss quality badge (`Good` / `Fair` / `Poor`) with automatic Low Data Mode bitrate adaptation, per-call X3DH E2EE key verification, group participant removal with automatic key rotation, and **Who Can Call Me / Allow Group Invites / Low Data Mode** controls in **Settings → Privacy**.
- **Minimize Without Hanging Up**: On Mobile, press **Minimize** or the device Back button to return to the app while call audio continues. Tap the floating mini-call card to reopen the call; use its mute or end controls as needed. On Web, minimize the call dialog without ending the active call.
- **Call History**: Open **Calls** from the Mobile tab bar or Web sidebar to view recent direct and group call activity. Use the phone button on a direct-call row to call that person again.
- **Live On-Device Subtitles & Translated Captions (`CC`)**: Tap the **Captions (`CC`)** button inside any active 1-on-1 or group voice/video call to view live E2EE-transcribed subtitles translated automatically into your preferred language (with optional original transcript below). On Android, speech recognition and ML Kit translation run **100% free on-device**; configure **Auto-Enable Call Subtitles**, **Language I Speak**, **Translate Subtitles Into**, **Show Original + Translated**, **Subtitle Text Size**, and pre-download offline Android translator models in **Settings → Privacy**.
- **Incoming Call Notifications (Phone & PC)**: Keep notifications enabled in app/browser/device settings. On **PC Web**, incoming calls show a native OS notification with **Accept** and **Hang up** buttons. On **Android**, incoming calls use a high-priority native call notification with **Answer** and **Decline** actions; when Android allows full-screen notifications, it can open the incoming-call screen over the lock screen. Android 13+ requires notification permission, and Android 14+ may require allowing full-screen notifications for Zookd Messenger in system settings. Push delivery requires the server's Firebase messaging credentials and an installed native build. Android force-stop blocks delivery until the app is opened again. **iOS** push requires EAS/APNs setup.

---

## 6. Chat Organization & Archiving

- **Archive Chats**: Archive any conversation to move it out of your primary inbox.
- **Independent Archiving**: Archiving a chat is private to your account — the other participant's chat remains in their inbox untouched.
- **Archived Tab**: View and unarchive conversations anytime from the **Archived** section.

---

## 7. Account, Linked Devices, Privacy Settings & Master Account Deletion

### 7.1 Profile Photo Cropper, Username Editing, Appearance & Linked E2EE Devices
- Navigate through dedicated **Settings sub-pages** (`Profile`, `Appearance`, `Privacy`, `Linked E2EE Devices`, `Account & Security`) on both Web and Mobile.
- Update your **Display Name**, unique **`@username`** (with real-time availability validation), **Bio**, and **Profile Photo** using the interactive drag-and-zoom circular crop editor.
- Customize your **Appearance** in Settings: choose **System** (automatically follows your device/OS light or dark setting), **Dark Mode**, or **Light Mode**, and pick your preferred **Primary Accent Color** (`WhatsApp Emerald`, `Ocean Blue`, `Royal Indigo`, `Electric Violet`, `Crimson Rose`, or `Warm Amber`).
- View your registered **E2EE Linked Devices** (`Settings` → `Linked E2EE Devices`), check key status, and revoke unused or compromised devices immediately (`DELETE /api/v1/devices/:deviceId`).

### 7.2 Privacy Controls, Phone Visibility & Permanent Chat Deletion
- **Phone Number Visibility**: Choose **Everyone**, **Friends Only**, or **Nobody** — controls both who sees your phone number in Contact Info and whether strangers can find or add you by phone number (you can always share your **User ID**).
- **Last Seen Privacy**: Choose **Everyone**, **Friends Only**, or **Nobody**.
- **Online Presence**: Toggle visibility of active online status.
- **Read Receipts**: Toggle whether read blue checkmarks are sent/shown.
- **Chat List & Contact Info Actions**: Pin, Mute, Mark Unread/Read, Archive, Block, view Shared Media/Docs/Links, verify 60-digit E2EE Safety Numbers, or **Permanently Delete Conversation** (which wipes messages and shared media files from all participants and the server).

### 7.3 Master Permanent Account Deletion (Irreversible)
If you wish to completely erase your account from Zookd Messenger:
1. Open **Settings** → **Permanently Delete My Account**.
2. Request and enter the **6-digit verification OTP** sent to your registered phone number.
3. Type the exact confirmation phrase: **`DELETE MY ACCOUNT PERMANENTLY`**.
4. Confirm deletion. The system executes an **atomic zero-PII purge**:
   - Your user record, profile, linked E2EE devices/pre-keys (`UserDevice`, `OneTimePreKey`), encrypted message envelopes, reactions, stars, uploaded encrypted/plaintext avatar and media files (`MediaObject`), friend list, friend requests, private chats, messages, call sessions/history, push tokens, and caches are permanently destroyed.
   - All active WebSocket connections for your account are evicted immediately (`account:deleted`).
   - Former friends immediately regain their friend slot capacity.
   - **Data cannot be recovered by you or by the platform operator.** Your phone number resets cleanly as if it had never registered.

## 7. Automatic Android App Updates (F-Droid Style)
- Zookd Messenger checks Neon Database automatically at launch and in real time whenever a new Android build is published.
- When a newer version is available, you receive an **App Update** notification — tapping it opens **Settings → App Updates**.
- Inside **App Updates**, inspect installed vs latest version details, **New Features**, **Bug Fixes**, and verified **SHA-256 checksum**, then tap **Download & Install** (granting **"Allow from this source"** once if Android prompts) to update in place.
