# Authentication & Session Security Lifecycle

> For complete details covering **Password Login**, **Google Firebase Phone Auth**, **Self-Service Password Reset**, and **Seeded Demo Accounts**, see [`../AUTHENTICATION_AND_FIREBASE.md`](../AUTHENTICATION_AND_FIREBASE.md).

## Phone Number Identity Model
Phone numbers formatted to the international **E.164 standard** serve as the root identity for all accounts (`^\+[1-9]\d{6,14}$`). Users choose their country dial code from a searchable 200+ country picker, while `formatToE164()` preserves leading zeros in QA test numbers (e.g., `+1` + `0000000001` $\rightarrow$ `+10000000001`).

## Authentication Flows

1. **New User Registration (`/auth/send-otp` + `/auth/register`, or Firebase Phone Auth `/auth/firebase-verify`)**: Verifies phone ownership with a 6-digit OTP and sets an Argon2id-hashed account password (min 6 characters).
2. **Returning User Sign-In (`/auth/login`)**: Authenticates via phone number and password directly with zero SMS latency or carrier fee.
3. **Self-Service Password Reset (`/auth/send-otp` with `purpose: "RESET_PASSWORD"` + `/auth/reset-password`)**: Verifies account existence first, dispatches OTP (via Firebase or backend SMS provider), validates OTP, and hashes the new password with Argon2id.

```mermaid
sequenceDiagram
    autonumber
    actor User as Mobile / Web Client
    participant API as Express Auth Module
    participant Limiter as Rate Limiter (Redis / In-Memory)
    participant SMS as Firebase Auth / SMS Gateway
    participant DB as PostgreSQL Database

    Note over User,DB: Returning Login (No SMS Required)
    User->>API: POST /api/v1/auth/login (phoneNumber, password)
    API->>DB: Lookup User + Verify Argon2id passwordHash
    API->>DB: Create UserSession with hashed refresh token
    API-->>User: Access Token (15m), Refresh Token (30d), Profile

    Note over User,DB: OTP Registration / Password Reset
    User->>API: POST /api/v1/auth/send-otp (phoneNumber, purpose)
    API->>Limiter: Check IP & Phone rate limit
    API->>DB: Verify user exists (if purpose == RESET_PASSWORD) & 60s cooldown
    API->>API: Generate 6-digit OTP & hash with Argon2id
    API->>DB: Store OtpVerification record (5 min expiry)
    API->>SMS: Dispatch SMS / devOtp (when ALLOW_DEV_MOCK_OTP=true)
    SMS-->>User: Delivers OTP

    User->>API: POST /api/v1/auth/register or /reset-password
    API->>DB: Verify Argon2id OTP hash & check attempts (< 5)
    API->>DB: Delete verified OTP record & save Argon2id passwordHash
    API-->>User: Issues tokens & authenticated session
```

## Security Controls
1. **Brute Force Protection**: Maximum 5 failed attempts per OTP record (`MAX_OTP_ATTEMPTS=5`). Exceeding attempts invalidates verification until a new OTP is issued.
2. **Rate Limiting**: IP-based and Phone-based rate limits (`60s` resend cooldown) prevent SMS spam and cost exhaustion.
3. **Argon2id Hashing**: Account passwords, OTPs, and refresh tokens are hashed using Argon2id prior to storage. Plaintext credentials are never saved.
4. **Token Rotation**: Each call to `/api/v1/auth/refresh` rotates both the access token and the refresh token, revoking the previous session token.
