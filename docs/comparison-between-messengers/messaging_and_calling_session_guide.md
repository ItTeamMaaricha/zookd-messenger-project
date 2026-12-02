# Messaging and Calling Systems
## Session guide: WhatsApp, Facebook Messenger, Instagram and Snapchat

**Compiled from this conversation**

This document brings together the session's discussion of how modern messaging, voice calling and video calling work, how four major platforms differ, and how to design similar capabilities in a React Native + Expo application with a Node.js backend.

> This is an organized reference guide based on the conversation, not a byte-for-byte export of the chat interface. Platform features and implementation details can change over time.

---

# Part I — How messaging works

## 1. The basic architecture of a messaging application

Most messaging applications combine several components:

- **Client applications:** Android, iOS and web applications used to send and receive messages.
- **Authentication:** Verifies user identity and manages sessions and devices.
- **Messaging service:** Validates, stores, routes and delivers messages.
- **Database:** Stores users, conversations, message metadata, relationships and receipts.
- **Media storage:** Stores photos, videos, voice notes and attachments.
- **Notification service:** Sends push notifications to devices that may be offline or in the background.
- **Encryption/key management:** Protects message contents and manages cryptographic identities and sessions.
- **Real-time transport:** Commonly WebSockets for live events.

A simplified architecture:

```text
Sender app
   |
   | HTTPS / WebSocket over TLS
   v
Backend
   +-- Authentication
   +-- Messaging service
   +-- Conversation service
   +-- Database
   +-- Media storage
   +-- Notifications
   +-- Encryption/key services
   |
   | WebSocket / HTTPS / push
   v
Recipient app
```

### 1.1 What happens when a message is sent?

Imagine Alice sends “Hello” to Bob:

1. Alice writes a message and presses Send.
2. The app creates a message object containing identifiers such as a message ID, conversation ID, sender ID and timestamp.
3. In an end-to-end encrypted system, the sender's device encrypts the content before transmission.
4. The client sends the message over an authenticated connection, often WebSocket or HTTPS.
5. The backend validates the sender, conversation membership and permissions.
6. The backend persists the message or creates a durable delivery record.
7. If Bob is connected, the backend attempts immediate delivery.
8. If Bob is offline, the message remains available for later delivery.
9. Bob's app receives, decrypts (when applicable), stores and displays the message.
10. Bob's app sends delivery and possibly read acknowledgements.

The exact steps differ by platform, but this is the general lifecycle.

### 1.2 HTTP versus WebSocket

**HTTP/HTTPS** is commonly used for:
- Login and registration.
- Fetching conversation history.
- Uploading media.
- Profile and settings APIs.
- Other request/response operations.

**WebSocket** provides a persistent, bidirectional connection:
- The client can send events to the server.
- The server can push events to the client without waiting for a new request.
- It is useful for messages, typing indicators, presence, receipts and call signaling.

WebSocket is a transport mechanism, not an encryption protocol. TLS protects the connection. End-to-end encryption is a separate layer that protects content from being read by the service provider.

### 1.3 Offline delivery

When Bob is offline, Alice's message should not be discarded. A reliable system persists the message and makes it available when Bob reconnects. Push notifications are useful alerts, but should not be the source of truth for message delivery. The durable backend record or queue is the source of truth.

---

## 2. WhatsApp

**Primary design philosophy:** private, reliable communication.

WhatsApp is phone-number-centric and provides end-to-end encryption by default for personal messages and calls.

### 2.1 Encryption

WhatsApp uses the Signal Protocol for end-to-end encrypted messaging. Important concepts include:

- Identity keys.
- Signed prekeys.
- One-time prekeys.
- Session establishment.
- Message encryption and authentication.
- Key rotation and session management.

At a high level:

1. Bob's device generates cryptographic key material.
2. Public key material is made available through the service.
3. Alice's device obtains the information needed to establish an encrypted session.
4. Alice encrypts the message locally.
5. The service routes the ciphertext.
6. Bob's device decrypts it using its cryptographic session state.

The server can route the encrypted message but should not ordinarily be able to read its plaintext.

Illustrative example:

```text
Plaintext:  Hello Bob!
Ciphertext: 8fA9xK2pLm7Qz91...
```

The ciphertext above is only illustrative, not an actual WhatsApp output.

### 2.2 Offline messages and history

The service can retain encrypted messages for delivery while a recipient is offline. After delivery, pending delivery copies are handled according to the service's lifecycle. Chat history is maintained on users' devices and can be transferred or backed up using supported mechanisms. Encrypted backups are available when users enable the relevant feature.

### 2.3 Message statuses

- **One grey tick:** sent to WhatsApp's service.
- **Two grey ticks:** delivered to recipient device(s).
- **Two blue ticks:** read, subject to read-receipt settings and conversation type.

### 2.4 Groups

A group has a group ID, name, participants, administrators, permissions, settings and messages. Group encryption mechanisms, including sender-key techniques, help make encrypted group messaging more efficient than independently establishing a completely new encryption operation for every participant for every message.

### 2.5 Common features

- Phone-number-based registration.
- Individual and group chats.
- Voice messages.
- Voice and video calls.
- Photos, videos and documents.
- Disappearing messages.
- Message editing and deletion.
- Status updates.
- Linked devices.
- End-to-end encrypted personal conversations.
- Optional encrypted backups.

---

## 3. Facebook Messenger

**Primary design philosophy:** social-network-connected communication.

Messenger is closely connected to Facebook accounts, profiles, friends and social relationships.

### 3.1 Social graph

A social graph represents relationships between accounts. Messenger can use relationship and privacy information to determine:

- Who can message a person.
- Which messages appear in the main inbox.
- Which messages become message requests.
- Which accounts can be blocked or restricted.
- Which contacts may be suggested.

### 3.2 Message flow

A simplified flow:

```text
Sender app
   |
Authentication and permissions
   |
Conversation service
   |
Encryption / message processing
   |
Messaging infrastructure
   +-- Recipient online: attempt immediate delivery
   +-- Recipient offline: retain for later delivery
   |
Delivery acknowledgement
   |
Read receipt
```

Personal Messenger chats and calls have been upgraded to default end-to-end encryption. Meta has described the use of the Signal Protocol alongside its Labyrinth Protocol. Messenger also provides secure storage for encrypted chat history so users can restore it on a new device using supported recovery methods, such as a PIN or cloud-stored key.

### 3.3 Message requests

When someone outside an accepted conversation sends a message, it may be routed to Message Requests rather than the primary inbox. The recipient can accept, delete, block or report the request.

### 3.4 Common features

- Facebook account integration.
- One-to-one and group chats.
- Message requests.
- Voice and video calling.
- Stickers and GIFs.
- Reactions.
- Editing and deletion.
- Disappearing messages.
- Media and file sharing.
- Multi-device synchronization.
- End-to-end encrypted personal conversations.

---

## 4. Instagram Direct Messages

**Primary design philosophy:** communication around social content.

Instagram messaging is closely connected to posts, Reels, Stories, profiles, creators and shared interests.

### 4.1 Social relationships and inboxes

Following someone does not necessarily mean every message goes directly to the primary inbox. Instagram can route conversations into:

- **Primary:** conversations the user wants to see regularly.
- **General:** additional conversations, especially useful for creator and professional accounts.
- **Requests:** messages from people who are not already in accepted conversations.

### 4.2 Sharing existing content

A message can reference an existing post or Reel instead of uploading a new copy of the entire media file. Conceptually:

```json
{
  "messageId": "msg_123",
  "conversationId": "conv_456",
  "senderId": "alice",
  "type": "shared_post",
  "sharedContent": {
    "contentId": "reel_789"
  }
}
```

The recipient can access the referenced content only if they have permission to view it.

### 4.3 Encryption note

Meta announced in March 2026 that it would remove Instagram's opt-in end-to-end encrypted messaging option in the coming months because usage was low. Therefore, do not assume Instagram DMs have the same default E2EE protection as WhatsApp.

### 4.4 Common features

- Primary and General inboxes.
- Message requests.
- Text, photo and video messages.
- Voice messages.
- Reels and post sharing.
- Story replies.
- Reactions.
- Disappearing photos and videos.
- Group conversations.
- Voice and video calls.
- Editing and unsending.
- Professional account messaging tools.

---

## 5. Snapchat

**Primary design philosophy:** temporary, spontaneous and camera-first communication.

Snapchat places emphasis on Snaps, photos, videos, Stories and temporary conversations.

### 5.1 Snap flow

```text
Capture photo/video
       |
Add filters, text or effects
       |
Upload content
       |
Service routes the Snap
       |
Recipient is notified
       |
Recipient opens the Snap
       |
Retention / expiration lifecycle
```

A Snap and a regular Chat message can have different retention rules.

### 5.2 Message retention

Snapchat documents automatic deletion for ordinary one-to-one and group chats by default 24 hours after everyone has viewed a message, or 31 days after it was sent, whichever comes first. Other settings may be available, including after viewing, 24 hours after viewing, 7 days after viewing or never. Saved messages can remain in the conversation longer.

Disappearing messages do not guarantee that content is permanently unrecoverable. A recipient may take a screenshot, photograph the screen or preserve content elsewhere. Deletion from the interface is not the same as guaranteed immediate erasure from every system.

### 5.3 Friend model and features

Snapchat uses a friend-centric model, with features such as:

- Friend requests.
- Snapstreaks.
- Best Friends and friend emojis.
- Stories and Private Stories.
- Bitmoji.
- Snap Map.
- Group chats.
- Memories.
- Camera filters and lenses.
- Voice and video calling.

---

## 6. Messaging platform comparison

| Feature | WhatsApp | Messenger | Instagram | Snapchat |
|---|---|---|---|---|
| Account identity | Phone number | Facebook account | Instagram account | Snapchat account |
| Relationship model | Contacts | Social graph | Followers | Friends |
| Default E2EE for personal chats | Yes | Yes | No equivalent default guarantee | No equivalent default guarantee |
| Group chats | Yes | Yes | Yes | Yes |
| Message requests | Limited | Yes | Yes | Permission-dependent |
| Disappearing messages | Yes | Yes | Vanish mode | Yes |
| Read receipts | Yes | Yes | Yes | Yes |
| Voice messages | Yes | Yes | Yes | Yes |
| Voice/video calls | Yes | Yes | Yes | Yes |
| Stories | Status | Stories | Stories | Stories |

These are high-level comparisons. Feature availability and privacy behavior can vary by region, account type, conversation type and app version.

### 6.1 Core product differences

| Platform | Core philosophy |
|---|---|
| WhatsApp | Privacy and reliable communication |
| Messenger | Social-network communication |
| Instagram | Content-based communication |
| Snapchat | Temporary and camera-first communication |

### 6.2 Storage, deletion and encryption are different

Do not confuse these three concepts:

- A message can be encrypted but stored for years.
- A message can be unencrypted but automatically deleted.
- A message can be encrypted and automatically deleted.
- A message can disappear from the interface while a screenshot still exists.

---

# Part II — How voice and video calling work

## 7. Calling is different from messaging

A text message can be stored and delivered later. A live call requires continuous, low-latency audio and/or video transfer.

A calling system generally has two separate channels:

1. **Signaling:** establishes, manages and ends the call.
2. **Media transport:** transfers actual audio and video.

```text
Alice device <---- signaling ----> Signaling server <---- signaling ----> Bob device

Alice device <----------- audio/video media path -----------> Bob device
                   direct when possible, otherwise relayed
```

The signaling server normally does not need to carry the actual audio/video media.

## 8. Signaling

A typical call setup:

1. Alice presses the call button.
2. The client creates a unique call session.
3. The app sends a call invitation to the backend.
4. The backend validates permissions and recipient availability.
5. The backend notifies Bob.
6. Bob's device displays the incoming-call screen.
7. Bob accepts.
8. Both devices exchange connection descriptions and network candidates.
9. A media connection is established.
10. Audio and video begin flowing.

An illustrative signaling payload:

```json
{
  "event": "call:offer",
  "callId": "call_123",
  "conversationId": "conv_456",
  "callerId": "alice",
  "calleeId": "bob",
  "callType": "video"
}
```

Bob's acceptance might be represented as:

```json
{
  "event": "call:accept",
  "callId": "call_123",
  "userId": "bob"
}
```

These are example application-level payloads, not actual WhatsApp or Meta protocol messages.

## 9. WebRTC

WebRTC (Web Real-Time Communication) provides technologies and APIs for real-time communication, including:

- Microphone audio.
- Camera video.
- Screen sharing.
- Real-time data channels.

WebRTC is widely used in browsers and native applications. It handles media capture integration, encoding, connection negotiation and media transport, but the application still needs signaling and a production deployment strategy.

## 10. STUN, TURN and ICE

### 10.1 Why direct connections are difficult

Phones commonly connect through Wi-Fi routers, mobile carrier networks, corporate networks and public Wi-Fi. These networks often use NAT (Network Address Translation) and firewalls.

A phone may have a private address such as `192.168.1.15`, which is not directly reachable from the public internet.

### 10.2 STUN

STUN (Session Traversal Utilities for NAT) helps a device discover its public-facing address and port mapping.

### 10.3 ICE

ICE (Interactive Connectivity Establishment) gathers and tests possible network paths. Candidates can include:

- Local network addresses.
- Server-reflexive addresses discovered through STUN.
- Relayed addresses obtained through TURN.

The devices exchange candidates through signaling and test which path works.

### 10.4 TURN

TURN (Traversal Using Relays around NAT) relays media when direct communication cannot be established, for example because of restrictive NAT or firewall rules.

A TURN server forwards packets. It does not inherently decrypt media. Proper end-to-end media encryption can protect the content from the relay.

TURN bandwidth can become a significant infrastructure cost.

---

## 11. Audio capture and transmission

A typical audio path:

1. Microphone captures sound.
2. Device converts sound into digital samples.
3. Audio processing reduces noise and echo.
4. Codec compresses audio.
5. Media is encrypted.
6. Packets travel over the network.
7. Recipient decrypts and decodes audio.
8. Speaker plays the sound.

### 11.1 Audio codecs

**Opus** is a widely used WebRTC audio codec designed for interactive real-time communication. It supports voice and music, low latency and adaptable bitrate.

Other codecs include G.711 and AAC, though suitability depends on platform and communication stack.

### 11.2 Audio processing

Useful processing includes:

- Acoustic echo cancellation (AEC).
- Noise suppression.
- Automatic gain control (AGC).

Echo cancellation helps prevent the microphone from picking up audio from the device's own speaker and sending it back to the other participant.

---

## 12. Video capture and transmission

A typical video path:

1. Camera captures frames.
2. Device processes frames.
3. Video encoder compresses frames.
4. Media is packetized and transmitted.
5. Recipient reconstructs the stream.
6. Video is decoded.
7. Frames are rendered on screen.

Common real-time video codecs:

| Codec | Characteristics |
|---|---|
| VP8 | Broad WebRTC ecosystem support |
| VP9 | More compression-efficient in many situations |
| H.264 | Broad hardware and platform support |
| AV1 | Modern compression efficiency; processing requirements vary |

Devices negotiate compatible formats.

### 12.1 Adaptive bitrate

A call should adapt to network quality. It may reduce resolution, frame rate or bitrate when bandwidth drops.

Illustrative quality targets:

| Network condition | Possible resolution |
|---|---|
| Excellent | 1080p |
| Good | 720p |
| Moderate | 480p |
| Poor | 240p or audio-only |

These are not fixed standards. Actual quality depends on bandwidth, CPU, device capability and network conditions. Audio should generally be prioritized over video.

---

## 13. Group calling architectures

### 13.1 Mesh

Every participant sends media directly to every other participant.

For `N` participants, the number of pairwise connections is:

```text
N × (N - 1) / 2
```

| Participants | Pairwise connections |
|---:|---:|
| 2 | 1 |
| 3 | 3 |
| 4 | 6 |
| 5 | 10 |
| 10 | 45 |
| 20 | 190 |

Mesh can be simple for small groups, but upload bandwidth and device load grow quickly.

### 13.2 SFU

An SFU (Selective Forwarding Unit) receives media streams and forwards selected streams or layers to other participants. It generally avoids decoding and re-encoding every video stream.

Advantages:
- Lower participant upload requirements.
- Better support for larger group calls.
- Active-speaker layouts.
- Adaptive quality and selective forwarding.
- Easier participant management.

An SFU is a strong default for modern group video calling.

### 13.3 MCU

An MCU (Multipoint Control Unit) receives, decodes, mixes or composites streams and sends a combined output.

Advantages:
- Lower receiving-device complexity.
- Can deliver a combined stream.

Disadvantages:
- High server processing.
- More complex media processing.
- Potentially higher latency and cost.

### 13.4 Architecture comparison

| Characteristic | Mesh | SFU | MCU |
|---|---|---|---|
| Media server | No | Yes | Yes |
| Server processing | Low | Moderate | High |
| Client upload | High | Lower | Lower |
| Client download | Multiple streams | Multiple streams | Often one mixed stream |
| Scalability | Limited | High | Depends on capacity |
| Media mixing | No | Usually no | Yes |
| Typical use | Small groups | Modern group calls | Specialized conferencing |

---

## 14. How the four platforms approach calls

### WhatsApp

WhatsApp provides end-to-end encrypted voice and video calls. Its public security documentation describes SRTP (Secure Real-time Transport Protocol) for call media. For multi-device calls, the calling device generates separate SRTP master secrets for recipient devices and sends them through encrypted signaling; the server does not receive those media secrets.

### Facebook Messenger

Meta has published calling-encryption details. Its engineering documentation describes WebRTC connections for one-to-one calls, ephemeral cryptographic sessions and SRTP media protection. Messenger also supports group calling and encrypted calling capabilities.

### Instagram

Instagram supports one-to-one voice/video calls, group calls, camera effects and content sharing during conversations. Its complete production media topology is not publicly documented in the same detail as some Messenger encryption work. Do not assume Instagram uses exactly the same implementation as WhatsApp.

### Snapchat

Snapchat emphasizes spontaneous, camera-first communication and supports voice calls, video calls, group calls, camera filters and lenses. Its exact internal media routing and calling encryption implementation are not fully public, so it would be misleading to assert a specific SFU or WebRTC deployment without evidence.

### Calling comparison

| Feature | WhatsApp | Messenger | Instagram | Snapchat |
|---|---|---|---|---|
| Voice calls | Yes | Yes | Yes | Yes |
| Video calls | Yes | Yes | Yes | Yes |
| Group calls | Yes | Yes | Yes | Yes |
| E2EE personal calls | Yes | Yes | No equivalent default guarantee | No equivalent default guarantee |
| Call links | Yes | Yes | Availability varies | Yes |
| Camera effects | Yes | Yes | Yes | Yes |
| Audio-only mode | Yes | Yes | Yes | Yes |
| Desktop calling | Yes | Yes | Platform-dependent | Platform-dependent |

---

# Part III — Building a messaging and calling application

## 15. Recommended application architecture

For a React Native + Expo application with Node.js, Express and PostgreSQL, a practical architecture is:

```text
React Native + Expo clients
       |
       | HTTPS / WebSocket
       v
API gateway / load balancer
       |
       v
Node.js + Express backend
       +-- Authentication
       +-- User service
       +-- Friend service
       +-- Conversation service
       +-- Message service
       +-- Call signaling service
       +-- Media service
       +-- Presence service
       +-- Notification service
       |
       +-- PostgreSQL
       +-- Redis
       +-- Object storage
       +-- FCM / APNs
       |
       +-- STUN / TURN
       +-- SFU media infrastructure
```

Start with a modular monolith rather than immediately splitting everything into microservices. Keep each domain logically separated so it can be extracted later if necessary.

## 16. Suggested PostgreSQL schema

Possible tables:

| Table | Responsibility |
|---|---|
| users | User accounts |
| user_devices | Registered devices |
| device_sessions | Authentication sessions |
| friendships | Accepted friendships |
| friend_requests | Pending requests |
| conversations | Individual and group chats |
| conversation_members | Participants |
| messages | Message records |
| message_receipts | Delivery and read states |
| attachments | Media references |
| message_reactions | Emoji reactions |
| message_deletions | Deletion and visibility state |
| user_blocks | Blocked users |
| user_presence | Online status |
| notification_tokens | Push notification devices |

### 16.1 Example messages table

```sql
CREATE TABLE messages (
    id UUID PRIMARY KEY,
    conversation_id UUID NOT NULL,
    sender_id UUID NOT NULL,

    message_type VARCHAR(30) NOT NULL,
    content TEXT,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    edited_at TIMESTAMPTZ,

    reply_to_message_id UUID,
    deleted_at TIMESTAMPTZ
);
```

For E2EE, `content` should contain ciphertext rather than readable plaintext, with additional encryption metadata as required.

### 16.2 Example message receipts table

```sql
CREATE TABLE message_receipts (
    message_id UUID NOT NULL,
    user_id UUID NOT NULL,

    delivered_at TIMESTAMPTZ,
    read_at TIMESTAMPTZ,

    PRIMARY KEY (message_id, user_id)
);
```

For groups, each participant can have their own receipt.

### 16.3 Separate friendships from conversations

A friendship determines who may initiate communication. A conversation represents an actual communication channel. Keeping these concepts separate makes group chats, permissions and future product features easier to manage.

---

## 17. Implementing real-time messaging

Socket.IO is a practical option for an initial Node.js implementation because it provides rooms, reconnection handling and acknowledgement mechanisms.

Illustrative sender:

```typescript
socket.emit("message:send", {
  conversationId: "conv_123",
  clientMessageId: "local_123",
  content: "Hello!"
});
```

Illustrative server:

```typescript
socket.on("message:send", async (payload) => {
  const message = await messageService.send({
    userId: socket.user.id,
    ...payload
  });

  io.to(payload.conversationId).emit(
    "message:new",
    message
  );
});
```

Illustrative receiver:

```typescript
socket.on("message:new", (message) => {
  chatStore.addMessage(message);
});
```

Production code must validate conversation membership, authorize every operation, persist before acknowledging, and handle retries and duplicate submissions.

## 18. Message delivery lifecycle

A useful state model:

```text
PENDING
  |
  v
SENT
  |
  v
DELIVERED
  |
  v
READ
```

- **PENDING:** created locally, waiting for server acknowledgement.
- **SENT:** persisted and accepted by the server.
- **DELIVERED:** received and acknowledged by recipient device.
- **READ:** recipient has opened the conversation and read the message.

A production system must also handle failures, retries, multiple devices and group receipts.

## 19. Offline message delivery

When a recipient is offline:

1. Authenticate the sender.
2. Validate conversation membership.
3. Persist the message.
4. Check recipient devices.
5. Queue delivery for offline devices.
6. Send a push notification when appropriate.
7. Deliver pending messages when the recipient reconnects.
8. Record acknowledgements.

Do not rely on push notifications as the actual message-delivery mechanism. They are signals to wake the app or prompt it to fetch pending messages.

## 20. End-to-end encryption

For private communication, E2EE is a strong design goal, but do not invent an encryption algorithm.

Study established protocols such as the Signal Protocol and their supported implementations.

Consider:
- Device identity keys.
- Prekeys.
- Session establishment.
- Message encryption.
- Key rotation.
- Forward secrecy.
- Group encryption.
- Multi-device synchronization.
- Device revocation.
- Encrypted backups.
- Key recovery.

Using a library that implements Signal-style encryption does not automatically make an entire application as secure as WhatsApp. Key management, device lifecycle, backups and metadata also matter.

---

## 21. Implementing calling

### 21.1 Recommended technology stack

| Layer | Suggested technology | Responsibility |
|---|---|---|
| Client | React Native + Expo + TypeScript | Call UI, camera, microphone |
| Media | WebRTC | Audio/video capture and transport |
| Signaling | Socket.IO + Node.js | Invitations, acceptance, SDP/ICE |
| Group media | LiveKit or mediasoup | SFU-based group calling |
| Network traversal | STUN + TURN | NAT and firewall traversal |
| Storage | PostgreSQL | Call history and metadata |
| Ephemeral state | Redis | Active sessions and presence |
| Notifications | FCM + APNs | Incoming-call and missed-call alerts |

Expo production note: WebRTC requires native support. Generally use an Expo development build or another native build configuration rather than relying on Expo Go. Integrate native calling and background-notification capabilities.

### 21.2 Call lifecycle

1. Alice presses Video Call.
2. Client creates a unique `callId`.
3. Backend validates friendship, blocking, permissions and availability.
4. Backend sends an incoming-call event or push notification.
5. Bob sees the incoming-call screen.
6. Bob accepts.
7. Devices exchange SDP descriptions and ICE candidates.
8. Direct or TURN-relayed media connection is established.
9. Audio and video begin flowing.
10. Backend records call completion and termination reason.

### 21.3 Call state machine

| State | Meaning |
|---|---|
| INITIATED | Caller started the call |
| RINGING | Recipient is being notified |
| ACCEPTED | Recipient answered |
| CONNECTING | Media connection is being established |
| CONNECTED | Media is flowing |
| REJECTED | Recipient rejected |
| MISSED | Nobody answered before timeout |
| BUSY | Recipient is already in another call |
| ENDED | Call completed |
| FAILED | Setup or connection failed |

Do not confuse ACCEPTED with CONNECTED. A person can answer while media negotiation is still in progress.

### 21.4 Suggested signaling events

| Event | Direction | Purpose |
|---|---|---|
| `call:initiate` | Client → Server | Start call |
| `call:incoming` | Server → Client | Incoming call |
| `call:accept` | Client → Server | Accept |
| `call:reject` | Client → Server | Reject |
| `call:cancel` | Client → Server | Cancel outgoing call |
| `call:offer` | Client ↔ Server | SDP offer |
| `call:answer` | Client ↔ Server | SDP answer |
| `call:ice-candidate` | Client ↔ Server | ICE candidates |
| `call:connected` | Server → Clients | Connected state |
| `call:mute` | Client → Server | Mute state |
| `call:camera-toggle` | Client → Server | Camera state |
| `call:end` | Client → Server | End call |
| `call:missed` | Server → Client | Missed-call notification |

Every socket connection must be authenticated. Every event must be authorized against the call's participant list.

### 21.5 Simplified signaling example

```typescript
io.on("connection", (socket) => {
  socket.on("call:initiate", async (data) => {
    const call = await callService.create({
      callerId: socket.user.id,
      receiverId: data.receiverId,
      callType: data.callType
    });

    io.to(`user:${data.receiverId}`).emit(
      "call:incoming",
      call
    );

    socket.emit("call:initiated", call);
  });

  socket.on("call:accept", async (data) => {
    await callService.accept({
      callId: data.callId,
      userId: socket.user.id
    });

    io.to(`call:${data.callId}`).emit(
      "call:accepted",
      { callId: data.callId }
    );
  });

  socket.on("call:end", async (data) => {
    await callService.end({
      callId: data.callId,
      userId: socket.user.id
    });

    io.to(`call:${data.callId}`).emit(
      "call:ended",
      { callId: data.callId }
    );
  });
});
```

This is signaling only. SDP and ICE events require their own validation and routing. Actual media flows separately.

### 21.6 Simplified WebRTC example

Create a peer connection:

```typescript
const peerConnection = new RTCPeerConnection({
  iceServers: [
    {
      urls: "stun:your-stun-server.com:3478"
    },
    {
      urls: "turn:your-turn-server.com:3478",
      username: turnUsername,
      credential: turnCredential
    }
  ]
});
```

Capture microphone and camera:

```typescript
const localStream =
  await navigator.mediaDevices.getUserMedia({
    audio: true,
    video: true
  });
```

Add tracks:

```typescript
localStream.getTracks().forEach(track => {
  peerConnection.addTrack(track, localStream);
});
```

Create an offer:

```typescript
const offer =
  await peerConnection.createOffer();

await peerConnection.setLocalDescription(offer);

socket.emit("call:offer", {
  callId,
  sdp: offer
});
```

Receive the remote stream:

```typescript
peerConnection.ontrack = (event) => {
  const remoteStream = event.streams[0];

  // Attach remoteStream to the video component.
};
```

This is a conceptual example using browser-style APIs. For Expo, use a native-compatible WebRTC implementation and adapt camera, audio and rendering APIs to that library. React Native WebRTC is one option to investigate.

---

## 22. Production calling features

A production calling system should consider:

| Feature | Responsibility |
|---|---|
| Microphone mute | Stops local audio transmission |
| Camera toggle | Stops or resumes local video |
| Flip camera | Switches front and rear camera |
| Speaker mode | Changes audio output |
| Bluetooth | Routes audio through Bluetooth |
| Call waiting | Handles another incoming call |
| Busy detection | Prevents conflicting calls |
| Network recovery | Recovers from temporary failure |
| Call timer | Displays connected duration |
| Missed calls | Records unanswered calls |
| Background calling | Handles calls while app is backgrounded |
| Call history | Shows incoming, outgoing and missed calls |
| Group management | Participant join/leave controls |
| Screen sharing | Shares device screen where supported |

### 22.1 Android

Investigate:
- Android Telecom / Core-Telecom integration.
- Foreground services for ongoing calls.
- Full-screen incoming-call notifications where permitted.
- Audio focus.
- Bluetooth audio routing.

### 22.2 iOS

Investigate:
- CallKit.
- PushKit for supported VoIP incoming-call workflows.
- AVAudioSession.
- Background execution restrictions.

FCM alone is not a complete solution for reliable incoming VoIP calls, especially when an app is terminated. Implement platform-specific call notification handling and respect operating-system restrictions.

---

## 23. Encryption for calls

Two separate concepts matter:

**Transport encryption**
- TLS.
- DTLS.
- SRTP.

**End-to-end media encryption**
- Ensures only intended participants can decrypt media.

WebRTC commonly uses DTLS-SRTP to establish media encryption keys. However, ordinary WebRTC transport encryption does not necessarily protect media from an SFU that terminates the WebRTC connection.

For E2EE through an SFU, additional endpoint media encryption is needed, such as a properly designed encoded-frame or insertable-stream encryption mechanism.

Recommendations:
- Do not invent an encryption protocol.
- Do not assume TURN automatically means E2EE.
- Do not assume WebRTC automatically protects media from every server.
- Have key management and multi-device design reviewed before production.

---

## 24. Infrastructure cost considerations

There are two broad deployment choices:

| Approach | Responsibility |
|---|---|
| Managed calling provider | Provider operates much of the media infrastructure |
| Self-hosted WebRTC/SFU | You manage media servers, TURN, bandwidth and scaling |

The largest infrastructure cost for video calling is often bandwidth rather than PostgreSQL.

Illustrative TURN example:
- 100 simultaneous two-person calls.
- Each participant sends 1 Mbps.
- All calls are relayed.

Approximate TURN traffic:

```text
100 calls × 2 participants × 1 Mbps
= 200 Mbps inbound
= 200 Mbps outbound
```

This excludes protocol overhead and retransmissions. Direct peer-to-peer calls do not send their media through your TURN infrastructure. SFU group calls have different bandwidth characteristics because the server receives and forwards selected streams.

### 24.1 Technologies to investigate

- **WebRTC:** real-time media technology — https://webrtc.org/
- **LiveKit:** open-source SFU and managed real-time infrastructure — https://livekit.io/
- **mediasoup:** low-level WebRTC SFU framework — https://mediasoup.org/
- **coturn:** open-source STUN/TURN server — https://github.com/coturn/coturn

---

## 25. Recommended development roadmap

### Messaging roadmap

| Phase | Features |
|---|---|
| 1 | Phone authentication, profiles, device registration |
| 2 | Friend requests, accepting friends, blocking |
| 3 | One-to-one messaging and WebSockets |
| 4 | Persistence, delivery and read receipts |
| 5 | Offline delivery and push notifications |
| 6 | Image, video and document sharing |
| 7 | Group conversations and administration |
| 8 | Voice messages and audio calling |
| 9 | E2EE and multi-device key management |
| 10 | Disappearing messages, advanced privacy and account deletion |

### Calling roadmap

**Stage 1 — One-to-one voice and video**
- WebRTC.
- Socket.IO signaling.
- STUN and TURN.
- Incoming-call notifications.
- Call history.
- Mute, speaker and camera controls.

**Stage 2 — Group calling**
- LiveKit or mediasoup.
- SFU architecture.
- Participant management.
- Active speaker detection.
- Adaptive video quality.
- Participant limits.

**Stage 3 — Production privacy and reliability**
- End-to-end media encryption.
- Multi-device calling.
- Network recovery.
- Call waiting.
- Background calling.
- Abuse prevention.
- Monitoring and diagnostics.

### Recommended starting architecture

For a new application, a strong practical starting point is:

**WebRTC + Socket.IO + LiveKit + PostgreSQL + Redis**

Keep your Node.js backend responsible for authentication, friend permissions, call invitations, participant authorization and call history. Let established media infrastructure handle real-time media routing.

---

# Part IV — Further decisions for the application

Before finalizing a production design, decide:

1. Voice only, voice and video, or voice first and video later?
2. SFU group calling, mesh for small groups, or no group calls initially?
3. Self-hosted media infrastructure, managed provider, or hybrid?
4. End-to-end encryption from the beginning, or transport encryption initially with E2EE planned later?

A reasonable default for a privacy-focused messaging application is:
- One-to-one voice and video using WebRTC.
- SFU for group calls.
- Managed or hybrid media infrastructure initially.
- E2EE as a core security requirement, designed before launch rather than bolted on later.

---

# Part V — Knowledge check

## Messaging architecture quiz

1. What is the primary purpose of WebSockets?
   - Encrypting messages.
   - Real-time two-way communication.
   - Storing message history.
   - Authenticating phone numbers.

   **Answer:** Real-time two-way communication.

2. In end-to-end encryption, who should be able to decrypt a personal message?
   - Only the backend server.
   - The sender and intended recipient devices.
   - The database administrator.
   - The push notification provider.

   **Answer:** The sender and intended recipient devices.

3. What should happen when the recipient is offline?
   - Discard the message.
   - Keep the sender waiting.
   - Persist the message and deliver it when the recipient reconnects.
   - Send only a push notification containing the full message.

   **Answer:** Persist the message and deliver it when the recipient reconnects.

4. What is the difference between friendship and conversation?
   - They are identical.
   - Friendship establishes a relationship; conversation represents a communication channel.
   - A conversation is always a group.
   - Friendship stores message content.

   **Answer:** Friendship establishes a relationship; conversation represents a communication channel.

---

# Reference links

The conversation referenced these official or primary resources for further reading:

- WhatsApp privacy and encryption explanations: https://www.whatsapp.com/security/
- Meta Engineering: https://engineering.fb.com/
- WebRTC documentation: https://webrtc.org/
- LiveKit: https://livekit.io/
- mediasoup: https://mediasoup.org/
- coturn: https://github.com/coturn/coturn

For platform-specific behavior, consult the current official support and security documentation because features and policies can change.
