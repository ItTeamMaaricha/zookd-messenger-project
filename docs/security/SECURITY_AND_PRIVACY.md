# Security & Privacy Model

## Threat Analysis & Countermeasures

| Threat Vector | Mitigation Strategy |
|---|---|
| **SMS OTP Brute Force** | Max 5 failed attempts per OTP record; 60s cooldown; IP-based rate limiting (3 requests/min). |
| **Credential & Token Theft** | Short-lived JWT access tokens (15m); Argon2id hashed refresh tokens stored in database; automatic rotation on use. |
| **Unauthorized Messaging** | Mandatory friendship authorization check prior to message ingestion on both REST and WebSocket channels. |
| **Friend Limit Circumvention** | Enforced at database transaction level via atomic count checks on both users. |
| **Eavesdropping / MITM** | Mandatory TLS 1.3 for all HTTP and WebSocket connections; DTLS-SRTP for all WebRTC audio media streams. |
| **Recoverable Account Deletion** | Hard deletion of records, physical media removal from disk/S3, and eviction from Redis caches. |

## Network Security Headers
The backend integrates **Helmet** to enforce:
- HTTP Strict Transport Security (HSTS)
- X-Content-Type-Options: nosniff
- X-Frame-Options: DENY
- Cross-Origin Resource Policy (CORP)

