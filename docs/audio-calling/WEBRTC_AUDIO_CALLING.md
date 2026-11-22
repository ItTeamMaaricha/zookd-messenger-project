# WebRTC Audio Calling Architecture

## Signaling and Media Flow
Voice communication uses **WebRTC peer-to-peer audio** with Socket.IO providing session description (SDP) and ICE candidate exchange.

```mermaid
sequenceDiagram
    actor Caller as Caller Client
    participant Server as Socket.IO Signaling Server
    participant Coturn as Coturn STUN/TURN Server
    actor Recipient as Recipient Client

    Caller->>Server: emit('call:initiate', { recipientId })
    Server->>Recipient: emit('call:incoming', { callId, callerInfo })
    Recipient-->>Server: Ringing status update

    Recipient->>Server: emit('call:accept', { callId })
    Server->>Caller: emit('call:accept', { callId })

    Caller->>Coturn: Gather ICE Candidates (STUN / TURN binding)
    Caller->>Server: emit('call:offer', { callId, sdpOffer })
    Server->>Recipient: Relay SDP Offer
    
    Recipient->>Coturn: Gather ICE Candidates
    Recipient->>Server: emit('call:answer', { callId, sdpAnswer })
    Server->>Caller: Relay SDP Answer

    Caller->>Server: emit('call:ice-candidate', candidate)
    Server->>Recipient: Relay ICE Candidate

    Note over Caller, Recipient: Direct P2P SRTP Audio Stream established (or TURN relay if symmetric NAT)

    Caller->>Server: emit('call:end', { callId, durationSeconds })
    Server->>Recipient: emit('call:end', { callId })
```

## NAT Traversal & Coturn Configuration
For clients behind restrictive symmetric NATs or corporate firewalls:
- **STUN (Port 3478 UDP)**: Discovers public reflective IP and port.
- **TURN (Port 5349 TLS / 3478 UDP)**: Relays encrypted SRTP media packets when direct P2P cannot be negotiated.
- Configuration file is located at `infrastructure/coturn/turnserver.conf`.

