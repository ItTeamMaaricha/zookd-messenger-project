# WebRTC & LiveKit SFU Audio Calling Architecture

> See dedicated calling guides: [`docs/individual-calling.md`](../individual-calling.md), [`docs/group-calling.md`](../group-calling.md), and [`docs/group-call-e2ee.md`](../group-call-e2ee.md).

## Dual-Topology Audio Pipeline (1-on-1 P2P + Group SFU + Live Escalation)
Zookd Messenger supports both **1-on-1 peer-to-peer WebRTC** calls and **LiveKit SFU group audio** calls, including live **in-call escalation (`P2P -> SFU_GROUP`)** when adding a 3rd participant via **Add Participant**.

```mermaid
sequenceDiagram
    actor Caller as Caller Client
    participant Server as Socket.IO + Calls API
    participant Coturn as STUN / Coturn TURN
    participant LiveKit as LiveKit SFU (Optional Group / Escalated)
    actor Recipient as Recipient Client

    Caller->>Server: emit('call:initiate', { recipientId })
    Server->>Recipient: emit('call:incoming', { callId, callerInfo })
    Recipient->>Server: emit('call:accept', { callId })
    Server->>Caller: emit('call:accept', { callId })

    Caller->>Coturn: Gather ICE Candidates (GET /api/v1/calls/ice-servers)
    Caller->>Server: emit('call:offer', { callId, sdpOffer })
    Server->>Recipient: Relay SDP Offer
    Recipient->>Server: emit('call:answer', { callId, sdpAnswer })
    Server->>Caller: Relay SDP Answer
    Caller->>Server: emit('call:ice-candidate', candidate)
    Server->>Recipient: Relay ICE Candidate

    Note over Caller, Recipient: Direct P2P DTLS-SRTP Audio Stream (mute synced via call:mute)

    Caller->>Server: POST /api/v1/calls/:id/escalate (inviteIds)
    Server->>LiveKit: Mint scoped room access tokens (mode: SFU_GROUP)
    Server->>Caller: emit('call:escalated', { roomName, livekitUrl, token })
    Server->>Recipient: emit('call:escalated', { roomName, livekitUrl, token })
    Note over Caller, LiveKit: Clients hot-swap P2P -> LiveKit Room with ExternalE2EEKeyProvider

    Caller->>Server: emit('call:end', { callId, durationSeconds })
    Server->>Recipient: emit('call:end', { callId })
```

## NAT Traversal, TURN, & LiveKit SFU
- **STUN/TURN (`GET /api/v1/calls/ice-servers`)**: Supplies Google STUN plus authenticated Coturn TURN (`infrastructure/coturn/turnserver.conf`) for clients behind restrictive symmetric NATs or corporate firewalls.
- **Audio Quality & Device Selection**: Web exposes `RTCPeerConnection.getStats()` health metrics and audio sink routing (`HTMLAudioElement.setSinkId()`), plus `call:cancel`, `call:busy`, and `call:mute` signaling.
- **Group Audio & E2EE**: Group calls (`POST /api/v1/calls/group`) and escalated P2P calls use LiveKit SFU (`infrastructure/livekit/livekit.yaml`) with `ExternalE2EEKeyProvider` client-side frame encryption. Native mobile WebRTC/LiveKit background calling requires EAS development builds.

