# Zookd Messenger — User Guide & Manual

Welcome to **Zookd Messenger**, a modern, secure, and intuitive messaging platform engineered with authentic WhatsApp styling, privacy-first connection rules, crystal-clear WebRTC voice calling, and encrypted authentication.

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

## 3. Real-Time Messaging Features

### 3.1 1-on-1 Direct Messaging
- Send instant messages with real-time WebSocket delivery (no page refresh or reopening chats required).
- View real-time **"typing..."** indicators and online presence indicators.

### 3.2 Message Delivery Status (Checkmarks)
- **Single Grey Tick ($\checkmark$)**: Message sent to server.
- **Double Grey Ticks ($\checkmark\checkmark$)**: Message delivered to recipient's device.
- **Double Blue Ticks ($\checkmark\checkmark$)**: Message read by recipient (respects Read Receipts privacy setting).

### 3.3 Editing & Deleting Messages
- **Edit Message**: Edit your sent message within **15 minutes**; displays an `(edited)` label.
- **Delete for Me**: Removes the message only from your own view.
- **Delete for Everyone**: Permanently erases the message content for all participants within a **24-hour window**.

### 3.4 Media & Attachments
- Share images, voice notes, and documents directly in your conversations.

---

## 4. Group Chats

- **Create Groups**: Click **New Group**, set a group name/description, and select participants **from your accepted friends list**.
- **Member Limits**: Groups support up to **200 members**.
- **Admin Controls**: Group creators hold Admin privileges to manage group rosters and roles.

---

## 5. WebRTC Voice Calling

- **1-Click Calling**: Open any direct friend conversation and tap the **Phone icon** in the top-right chat header (available on both Web and Mobile).
- **Peer-to-Peer Audio**: Audio streams directly between callers over WebRTC with automatic STUN/TURN NAT traversal. *(Note: Video calling and Stories are intentionally excluded to keep communication focused and private).*
- **In-Call Controls**:
  - **Mute / Unmute**: Toggle microphone during active calls.
  - **Speakerphone**: Toggle speaker output on mobile devices.
  - **Call Timer & End Call**: Live call duration counter and clean call termination.

---

## 6. Chat Organization & Archiving

- **Archive Chats**: Archive any conversation to move it out of your primary inbox.
- **Independent Archiving**: Archiving a chat is private to your account — the other participant's chat remains in their inbox untouched.
- **Archived Tab**: View and unarchive conversations anytime from the **Archived** section.

---

## 7. Account, Privacy Settings & Master Account Deletion

### 7.1 Profile Customization
- Update your **Display Name**, profile avatar, and personalized **Bio**.

### 7.2 Privacy Controls
- **Last Seen Privacy**: Choose **Everyone**, **Friends Only**, or **Nobody**.
- **Online Presence**: Toggle visibility of active online status.
- **Read Receipts**: Toggle whether read blue checkmarks are sent/shown.

### 7.3 Master Permanent Account Deletion (Irreversible)
If you wish to completely erase your account from Zookd Messenger:
1. Open **Settings** $\rightarrow$ **Permanently Delete My Account**.
2. Request and enter the **6-digit verification OTP** sent to your registered phone number.
3. Type the exact confirmation phrase: **`DELETE MY ACCOUNT PERMANENTLY`**.
4. Confirm deletion. The system executes an **atomic zero-PII purge**:
   - Your user record, profile, uploaded avatar/media files, friend list, friend requests, private chats, messages, call history, sessions, and caches are permanently destroyed.
   - Former friends immediately regain their friend slot capacity.
   - **Data cannot be recovered by you or by the platform operator.** Your phone number resets cleanly as if it had never registered.
