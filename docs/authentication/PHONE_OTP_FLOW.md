# Authentication & Session Security Lifecycle

## Phone Number Identity Model
Phone numbers formatted to the international **E.164 standard** serve as the root identity for all accounts.

```mermaid
sequenceDiagram
    autonumber
    actor User as Mobile / Web Client
    participant API as Express Auth Module
    participant Redis as Redis / Rate Limiter
    participant SMS as SMS Gateway (Twilio/Mock)
    participant DB as PostgreSQL Database

    User->>API: POST /api/v1/auth/send-otp (phoneNumber)
    API->>Redis: Check IP & Phone rate limit (max 3/min)
    API->>DB: Check cooldown (60s)
    API->>API: Generate 6-digit cryptographic OTP & hash with Argon2id
    API->>DB: Store OtpVerification record (5 min expiry)
    API->>SMS: Dispatch SMS with OTP code
    SMS-->>User: Delivers SMS to mobile device

    User->>API: POST /api/v1/auth/verify-otp (phoneNumber, otp)
    API->>DB: Fetch latest OTP record
    API->>API: Verify Argon2id hash & check attempts (< 5)
    API->>DB: Upsert User & Profile records
    API->>DB: Delete verified OTP record
    API->>API: Sign JWT Access Token (15 min) & Refresh Token (30 days)
    API->>DB: Persist UserSession with hashed refresh token
    API-->>User: Returns Access Token, Refresh Token, and User Profile
```

## Security Controls
1. **Brute Force Protection**: Maximum 5 failed attempts per OTP record. Exceeding attempts invalidates the record immediately.
2. **Rate Limiting**: IP-based and Phone-based rate limits prevent SMS spam and cost exhaustion.
3. **Argon2id Hashing**: OTPs and refresh tokens are hashed using Argon2id with memory-hard parameters prior to storage. Plaintext credentials are never saved.
4. **Token Rotation**: Each call to `/api/v1/auth/refresh` rotates both the access token and the refresh token, revoking the previous session token.

