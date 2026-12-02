# Zookd Messenger — Unified Authentication & Firebase Guide

This document details the production authentication system for **Zookd Messenger**, combining **Phone Number Identity**, **Password Protection for Logins**, **OTP Verification (SMS & Google Firebase)**, and **Self-Service Password Reset via OTP**.

---

## 1. Authentication Architecture Overview

Zookd Messenger utilizes a hybrid identity and security model tailored for messaging:

1. **Phone Number as Root Identifier**: All accounts are uniquely anchored to an international **E.164 standard** phone number (e.g. `+12345678901`, `+919876543210`).
2. **Mandatory Password on Sign-In**: To eliminate SMS latency, carrier fees, and network failures on every returning session, existing users authenticate directly with their **Phone Number + Password**.
3. **Phone Verification on Registration**: New accounts require OTP phone verification (via Google Firebase Phone Auth or SMS Gateway) followed by setting an account password.
4. **Self-Service Password Reset**: If a user forgets their password, they request an OTP sent to their verified phone number and set a new password in a single secure flow.
5. **Token Lifecycle**: Sessions use short-lived JWT Access Tokens (15 minutes) and rotating, Argon2-hashed Refresh Tokens (30 days) stored securely in `UserSession`.

```mermaid
sequenceDiagram
    autonumber
    actor User as User (Web / Mobile)
    participant Client as Zookd Client App
    participant API as Backend Auth Module
    participant DB as PostgreSQL Database
    participant SMS as SMS / Firebase Auth

    Note over User,Client: Flow 1: Returning User Login
    User->>Client: Enters Phone Number + Password
    Client->>API: POST /api/v1/auth/login { phoneNumber, password }
    API->>DB: Query User by phoneNumber (including passwordHash)
    API->>API: Verify Password with Argon2id
    API->>DB: Create UserSession with hashed Refresh Token
    API-->>Client: Returns { accessToken, refreshToken, user }
    Client-->>User: Authenticated into WhatsApp-style chat interface

    Note over User,Client: Flow 2: New User Registration
    User->>Client: Enters Phone Number
    Client->>API: POST /api/v1/auth/send-otp { phoneNumber }
    API->>SMS: Dispatch 6-digit OTP code
    SMS-->>User: SMS arrives on device
    User->>Client: Enters OTP + Chooses Password (+ Optional Name)
    Client->>API: POST /api/v1/auth/register { phoneNumber, otp, password, displayName }
    API->>DB: Validate OTP (single-use, not expired, attempts < 5)
    API->>API: Hash Password with Argon2id
    API->>DB: Upsert User, Profile & UserSession
    API-->>Client: Returns { accessToken, refreshToken, user }

    Note over User,Client: Flow 3: Password Reset
    User->>Client: Clicks "Forgot Password?" & enters Phone Number
    Client->>API: POST /api/v1/auth/send-otp { phoneNumber, purpose: "RESET_PASSWORD" }
    API->>SMS: Dispatch Reset OTP
    SMS-->>User: SMS arrives on device
    User->>Client: Enters OTP + New Password
    Client->>API: POST /api/v1/auth/reset-password { phoneNumber, otp, newPassword }
    API->>DB: Validate OTP & update passwordHash in User
    API-->>Client: Success confirmation
    Client->>API: Auto-login with new password
    Client-->>User: Authenticated into app
```

---

## 2. Google Firebase Phone Authentication (Zero-Cost Global SMS)

### Why Firebase Phone Auth?
- **10,000 Free Verifications/Month**: Firebase provides up to 10,000 free phone number verifications every month globally.
- **Global Coverage**: Delivers SMS to over 200 countries and territories without maintaining international carrier routing contracts.
- **Built-in Bot Protection**: Google reCAPTCHA (Web) and Google Play Integrity / SafetyNet (Android) prevent SMS toll fraud automatically.

### Architecture with Firebase
```mermaid
sequenceDiagram
    autonumber
    actor User as User
    participant App as Web / Mobile App
    participant FB as Google Firebase Auth
    participant API as Zookd Backend
    participant DB as PostgreSQL

    User->>App: Enters Phone Number (+1234567890)
    App->>FB: signInWithPhoneNumber(phoneNumber, recaptchaVerifier)
    FB-->>User: Delivers SMS with Google OTP
    User->>App: Enters OTP code
    App->>FB: confirmationResult.confirm(otpCode)
    FB-->>App: Returns Firebase UserCredential & idToken
    App->>API: POST /api/v1/auth/firebase-verify { idToken, phoneNumber }
    API->>API: Verify Firebase idToken (Firebase Admin SDK or Google certs)
    API->>DB: Upsert User & Profile records
    API->>DB: Generate Zookd JWT Access & Refresh Tokens
    API-->>App: Returns Zookd tokens & user profile
    App-->>User: Ready to set password or chat
```

### Firebase Console Setup Guide

#### Step 1: Create a Firebase Project
1. Go to the [Firebase Console](https://console.firebase.google.com/).
2. Click **Add Project**, name it `zookd-messenger` (or your company name), and follow the prompts.

#### Step 2: Enable Phone Authentication
1. In the Firebase Console left menu, navigate to **Build** $\rightarrow$ **Authentication**.
2. Click the **Sign-in method** tab.
3. Under **Sign-in providers**, click **Phone**.
4. Toggle **Enable** to ON.
5. *(Optional for testing)* Add test phone numbers (e.g. `+1 650-555-3434` with code `123456`) under **Phone numbers for testing** to verify instantly without SMS delivery.
6. Click **Save**.

#### Step 3: Web App Configuration
1. In **Project Overview**, click the **Web icon (`</>`)** to add a web application.
2. Register app name: `zookd-web`.
3. Firebase will provide configuration keys:
   ```javascript
   const firebaseConfig = {
     apiKey: "AIzaSy...",
     authDomain: "zookd-messenger.firebaseapp.com",
     projectId: "zookd-messenger",
     storageBucket: "zookd-messenger.appspot.com",
     messagingSenderId: "...",
     appId: "..."
   };
   ```
4. Save these in `apps/web/.env`:
   ```bash
   VITE_FIREBASE_API_KEY="AIzaSy..."
   VITE_FIREBASE_AUTH_DOMAIN="zookd-messenger.firebaseapp.com"
   VITE_FIREBASE_PROJECT_ID="zookd-messenger"
   ```

#### Step 4: Android & iOS Configuration (React Native / Expo)
1. In Firebase Console, click **Add App** $\rightarrow$ **Android**.
2. Package name: `com.zookd.messenger` (matching `apps/mobile/app.json`).
3. Download `google-services.json` and place it in `apps/mobile/`.
4. For iOS: Register iOS bundle ID `com.zookd.messenger`, download `GoogleService-Info.plist`, and place it in `apps/mobile/`.
5. In `apps/mobile/app.json`, ensure the plugins are registered:
   ```json
   {
     "expo": {
       "android": {
         "package": "com.zookd.messenger",
         "googleServicesFile": "./google-services.json"
       },
       "ios": {
         "bundleIdentifier": "com.zookd.messenger",
         "googleServicesFile": "./GoogleService-Info.plist"
       }
     }
   }
   ```

#### Step 5: Backend Firebase Verification Configuration
The backend verifies Firebase ID tokens via Google's public `tokeninfo` verification endpoint (`https://oauth2.googleapis.com/tokeninfo`) against your project ID (no service account JSON required):
1. Set in `backend/.env` (defaults already match `zookd-messenger`):
   ```bash
   FIREBASE_PROJECT_ID="zookd-messenger"
   FIREBASE_API_KEY="AIzaSy..."
   ```

---

## 3. Alternative Zero-Cost SMS Solutions

If you prefer direct HTTP-based SMS gateways rather than Firebase, Zookd Messenger supports custom gateways out-of-the-box via the `CustomHttpSmsProvider`:

### 1. Android Phone SMS Gateway (100% Free)
You can turn any Android smartphone into an SMS gateway that sends real text messages globally using its existing mobile plan:
1. Install an open-source Android SMS gateway app (e.g. [SMS Gateway for Android](https://github.com/capcom6/android-sms-gateway) or [EnvayaSMS](https://github.com/envaya/envaya-sms)).
2. The app exposes a webhook endpoint on your local network or via an ngrok/Cloudflare tunnel (e.g. `https://my-sms-gateway.example.com/send`).
3. Set in `backend/.env`:
   ```bash
   SMS_PROVIDER="custom_http"
   SMS_GATEWAY_URL="https://my-sms-gateway.example.com/send"
   SMS_GATEWAY_METHOD="POST"
   SMS_GATEWAY_HEADERS='{"Authorization": "Bearer YOUR_SECRET_KEY", "Content-Type": "application/json"}'
   SMS_GATEWAY_BODY_TEMPLATE='{"to": "{{to}}", "message": "{{message}}"}'
   ```
4. When a user requests an OTP, your backend triggers the Android device to dispatch the SMS via standard cellular carrier SIM!

### 2. Commercial Providers (Twilio, Vonage, AWS SNS)
Switch seamlessly by toggling `SMS_PROVIDER="twilio"`:
```bash
SMS_PROVIDER="twilio"
TWILIO_ACCOUNT_SID="ACxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx"
TWILIO_AUTH_TOKEN="xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx"
TWILIO_PHONE_NUMBER="+12345678901"
```

---

## 4. API Endpoints Specification

### 1. `POST /api/v1/auth/login`
Authenticates an existing user using their phone number and password.

- **Request Body**:
  ```json
  {
    "phoneNumber": "+12345678901",
    "password": "UserPassword123!",
    "deviceInfo": {
      "platform": "web",
      "deviceId": "browser-chrome-123"
    }
  }
  ```
- **Response (200 OK)**:
  ```json
  {
    "success": true,
    "data": {
      "accessToken": "eyJhbGciOiJIUzI1NiIsIn...",
      "refreshToken": "eyJhbGciOiJIUzI1NiIsIn...",
      "expiresIn": 900,
      "user": {
        "id": "c1a2b3...",
        "phoneNumber": "+12345678901",
        "profile": {
          "displayName": "Alex Carter",
          "username": "user_a1b2c3",
          "bio": "Hey there! I am using Zookd Messenger."
        }
      }
    }
  }
  ```

---

### 2. `POST /api/v1/auth/register`
Creates a new account or verifies a new phone number using a single-use OTP and creates the account password.

- **Request Body**:
  ```json
  {
    "phoneNumber": "+12345678901",
    "otp": "654321",
    "password": "SecurePassword123!",
    "displayName": "Alex Carter",
    "deviceInfo": {
      "platform": "android"
    }
  }
  ```
- **Response (201 Created)**:
  ```json
  {
    "success": true,
    "message": "Registration successful",
    "data": {
      "accessToken": "...",
      "refreshToken": "...",
      "expiresIn": 900,
      "user": { ... }
    }
  }
  ```

---

### 3. `POST /api/v1/auth/send-otp`
Dispatches a 6-digit verification code to the requested phone number.

- **Request Body**:
  ```json
  {
    "phoneNumber": "+12345678901",
    "purpose": "AUTH"
  }
  ```
  *(Note: `purpose` can be `"AUTH"` or `"RESET_PASSWORD"`)*
- **Response (200 OK)**:
  ```json
  {
    "success": true,
    "message": "Verification code sent successfully",
    "data": {
      "cooldownSeconds": 60,
      "devOtp": "654321" // Only provided in development mode
    }
  }
  ```

---

### 4. `POST /api/v1/auth/reset-password`
Validates the SMS OTP and updates the user's password.

- **Request Body**:
  ```json
  {
    "phoneNumber": "+12345678901",
    "otp": "654321",
    "newPassword": "NewStrongPassword2026!"
  }
  ```
- **Response (200 OK)**:
  ```json
  {
    "success": true,
    "message": "Password has been successfully updated. You can now sign in with your new password."
  }
  ```

---

### 5. `POST /api/v1/auth/firebase-verify`
Exchanges a verified Google Firebase `idToken` for Zookd Messenger JWT tokens.

- **Request Body**:
  ```json
  {
    "idToken": "eyJhbGciOiJSUzI1NiIsImtpZ...",
    "phoneNumber": "+12345678901",
    "deviceInfo": {
      "platform": "web"
    }
  }
  ```
- **Response (200 OK)**:
  ```json
  {
    "success": true,
    "message": "Firebase verification successful",
    "data": {
      "accessToken": "...",
      "refreshToken": "...",
      "user": { ... }
    }
  }
  ```

### 6. `ALL /api/v1/auth/seed-demo-accounts`
Idempotently seeds or refreshes all 5 demo accounts, mutual friendships (`Alice` $\leftrightarrow$ `Bob` $\leftrightarrow$ `Shashank`), pending friend request (`Charlie` $\rightarrow$ `Alice`), and sample conversations in the connected PostgreSQL database (local or hosted). Also runs automatically on server boot (`seedDemoAccounts()`).

- **Response (200 OK)**:
  ```json
  {
    "success": true,
    "message": "Demo accounts seeded successfully",
    "data": {
      "success": true,
      "users": [
        { "name": "Alice Johnson", "phone": "+10000000001" },
        { "name": "Alice (QA Test)", "phone": "+1000000001" },
        { "name": "Bob Smith", "phone": "+10000000002" },
        { "name": "Charlie Davis", "phone": "+10000000003" },
        { "name": "Shashank", "phone": "+918004669175" }
      ],
      "defaultPassword": "password123 (also accepts Password123!)"
    }
  }
  ```

---

## 5. Security & Cryptographic Standards

| Component | Standard / Algorithm | Description |
|---|---|---|
| **Password Hashing** | **Argon2id** | Memory-hard key derivation function (RFC 9106), winner of the Password Hashing Competition. Highly resistant to GPU and ASIC brute-force attacks. |
| **OTP Hashing** | **Argon2id** | 6-digit OTP codes are hashed before being stored in PostgreSQL. Raw OTPs are never stored in plaintext. |
| **Refresh Token Storage** | **Argon2id** | Refresh tokens are hashed prior to storage in `UserSession`. Even a full database leak cannot compromise active refresh tokens. |
| **Brute Force Defense** | **Max 5 Attempts** | OTP records permit a maximum of 5 failed verification attempts before permanent invalidation. |
| **OTP Expiry** | **300 seconds (5 min)** | Codes expire automatically after 5 minutes. |
| **Resend Cooldown** | **60 seconds** | Rate limit enforced at database and IP level to prevent spam. |

---

## 6. Seed Accounts for Testing

Both local PostgreSQL (`pnpm db:seed`) and the hosted database (`seedDemoAccounts()` on boot / `GET /api/v1/auth/seed-demo-accounts`) are pre-populated with 5 ready-to-use demo accounts across web and mobile:

| Name | Username | Country / Dial Code | National Input | Full E.164 Number | Password (`ALLOW_DEV_MOCK_OTP=true`) | Notes |
|---|---|---|---|---|---|---|
| **Alice Johnson** | `alice` | 🇺🇸 US (`+1`) | `0000000001` | `+10000000001` | `password123` / `Password123!` | Friend with Bob & Shashank |
| **Alice (QA Test)** | `alicetest` | 🇺🇸 US (`+1`) | `000000001` | `+1000000001` | `password123` / `Password123!` | 9-digit US QA fast-test account |
| **Bob Smith** | `bob` | 🇺🇸 US (`+1`) | `0000000002` | `+10000000002` | `password123` / `Password123!` | Friend with Alice & Shashank |
| **Charlie Davis** | `charlie` | 🇺🇸 US (`+1`) | `0000000003` | `+10000000003` | `password123` / `Password123!` | Pending friend request $\rightarrow$ Alice |
| **Shashank** | `shashank` | 🇮🇳 India (`+91`) | `8004669175` | `+918004669175` | `password123` / `Password123!` | Friend with Alice & Bob |

- When `ALLOW_DEV_MOCK_OTP=true`, `loginWithPassword()` accepts both **`password123`** and **`Password123!`** interchangeably for seeded demo accounts.
- `formatToE164()` preserves leading-zero test numbers (e.g., `0000000001` stays `+10000000001`).
- In development mode (`ALLOW_DEV_MOCK_OTP=true`), the UI displays a **"Demo Verification Code (Autofill Code)"** banner with `devOtp`, an instant **"⚡ Get Instant Test Code"** button, and static OTP `123456` bypass.
