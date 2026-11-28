# Zookd Messenger — User Guide & Manual

Welcome to **Zookd Messenger**, a modern, secure, and intuitive messaging platform engineered with authentic WhatsApp styling, privacy-first connection rules, crystal-clear WebRTC voice calling, and encrypted authentication.

---

## 1. Getting Started & Account Security

### 1.1 Creating a New Account
1. Open Zookd Messenger on the Web or Mobile app.
2. Select your country from the country code dropdown (over 200 countries supported with international dial codes).
3. Enter your phone number.
4. Click **Send Verification Code**.
5. Enter the 6-digit SMS verification code received on your mobile device (powered by Google Firebase Phone Auth).
6. Enter your chosen **Password** (minimum 6 characters) and your **Display Name**.
7. Click **Create Account & Sign In**.

### 1.2 Signing In (Returning Users)
Zookd Messenger protects your account with password security so you do not have to wait for an SMS every time you log in:
1. Select your country code and enter your registered phone number.
2. Enter your account **Password**.
3. Click **Sign In**. You will immediately enter your chat screen.

### 1.3 Self-Service Password Reset
If you ever forget your password:
1. On the login screen, click **Forgot password?**.
2. Enter your registered phone number and click **Send Reset Code**.
3. Enter the 6-digit verification code sent to your phone.
4. Type your new password and confirm it.
5. Click **Reset Password & Sign In**. Your password is updated instantly and you are automatically signed in.

---

## 2. Privacy & The 100-Friend Connection Rule

Zookd Messenger is built on a **privacy-first, anti-spam philosophy**:
- **Dunbar's Relationship Model**: Each user has a maximum capacity of **100 close friends**. This eliminates spam bots, unsolicited marketing messages, and identity harvesting.
- **Mutual Friendship Prerequisite**: Non-friends **cannot** send you messages or call you. Conversations can only occur once a friend request has been mutually accepted.

### How to Connect with Friends:
1. Navigate to the **Friends** tab.
2. Search for a friend using their unique `@username` or phone number.
3. Click **Add Friend** to dispatch a friend request.
4. Once the recipient accepts your request in their **Requests** tab, both of you can message and call each other.

---

## 3. Real-Time Messaging Features

### 3.1 1-on-1 Direct Messaging
- Send unlimited instant messages with real-time delivery via WebSockets.
- See real-time **typing indicators** and online presence indicators.

### 3.2 Message Delivery Status (Checkmarks)
- **Single Grey Tick ($\checkmark$)**: Message successfully sent to the server.
- **Double Grey Ticks ($\checkmark\checkmark$)**: Message delivered to recipient's device.
- **Double Blue Ticks ($\checkmark\checkmark$)**: Message read by recipient (can be toggled in Privacy settings).

### 3.3 Editing & Deleting Messages
- **Edit Message**: Found a typo? Edit your sent message within **15 minutes**. An "(edited)" indicator will be displayed.
- **Delete for Me**: Removes the message from your chat history without altering the other participant's screen.
- **Delete for Everyone**: Permanently erases the message for all participants in the conversation within a **24-hour window**.

### 3.4 Media & Attachments
- Share images, voice notes, and documents directly in your conversations.

---

## 4. Group Chats

- **Create Groups**: Click the **New Group** icon, name your group, optionally upload an avatar, and select friends from your contact list.
- **Member Limits**: Groups support up to **200 close members**.
- **Admin Controls**: Group creators have admin privileges to manage group settings and member rosters.

---

## 5. WebRTC Voice Calling

- **1-Click Calling**: Open any direct conversation and click the **Phone icon** at the top right of the chat header.
- **Crystal Clear Audio**: Audio is streamed peer-to-peer using high-definition Opus audio codecs over WebRTC.
- **Full Call Controls**:
  - **Mute / Unmute**: Toggle microphone during call.
  - **Speakerphone**: Toggle speaker output on mobile devices.
  - **End Call**: Terminate the call session cleanly.

---

## 6. Chat Organization & Archiving

- **Archive Chats**: Swipe or click the archive button on any conversation to hide it from your primary inbox.
- **Independent Archiving**: Archiving a chat only hides it for you; the other participant's chat remains untouched.
- **Archived Tab**: Access all archived conversations under the **Archived** tab at any time.

---

## 7. Account & Privacy Settings

### 7.1 Profile Customization
- Update your **Display Name**, profile avatar, and personalized **Bio status** ("Hey there! I am using Zookd Messenger.").

### 7.2 Privacy Controls
- **Last Seen Privacy**: Choose who can see your last seen status (**Everyone**, **Friends Only**, or **Nobody**).
- **Online Presence**: Toggle whether others can see when you are currently active.
- **Read Receipts**: Toggle whether sent messages show blue checkmarks when read.

### 7.3 Master Permanent Account Deletion
If you choose to leave the platform:
1. Open **Settings** $\rightarrow$ **Security** $\rightarrow$ **Delete Account**.
2. Enter your phone number and confirm your password / deletion OTP.
3. The system executes a **hard deletion**: your user profile, messages, attachments, sessions, and friendship records are permanently erased from the database with **zero retained personal data**.
