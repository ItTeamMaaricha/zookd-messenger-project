# Environment Variables Reference

See `.env.example` for the complete template. Key groups:
- **Server**: `NODE_ENV`, `PORT` (`4000`), `HOST` (`0.0.0.0`), `API_PREFIX` (`/api/v1`), `CORS_ORIGINS`
- **Database & Redis**: `DATABASE_URL`, `REDIS_ENABLED` (`false` uses in-memory fallback), `REDIS_URL`
- **JWT & OTP**: `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `ALLOW_DEV_MOCK_OTP`, `SMS_PROVIDER` (`mock` | `twilio` | `aws_sns` | `custom_http`), `FIREBASE_PROJECT_ID`, `FIREBASE_API_KEY`
- **WebRTC & LiveKit SFU**: `STUN_SERVERS`, `TURN_SERVER_URL`, `TURN_SERVER_USERNAME`, `TURN_SERVER_CREDENTIAL`, `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`
- **Storage**: `STORAGE_DRIVER` (`local` | `s3` | `minio` | `r2`), `STORAGE_LOCAL_DIR`, `S3_ENDPOINT`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_REGION`, `MEDIA_RETENTION_DAYS`
- **Push & Observability**: `EXPO_ACCESS_TOKEN` (Expo/APNs delivery), `FCM_SERVICE_ACCOUNT_JSON` (FCM HTTP v1 service-account JSON for Android), `LOG_LEVEL`, `METRICS_ENABLED`
- **Web (`apps/web/.env`)**: `VITE_API_URL`, `VITE_SOCKET_URL`, `VITE_FIREBASE_*`
- **Mobile (`apps/mobile/.env`)**: `EXPO_PUBLIC_API_URL`, `EXPO_PUBLIC_SOCKET_URL`

Android registers native FCM tokens and uses `FCM_SERVICE_ACCOUNT_JSON` on the backend to send HTTP v1 pushes. Store the service-account JSON as a deployment secret; never commit it. The old `FCM_SERVER_KEY` legacy FCM key is not used. iOS continues to use Expo push delivery and therefore needs an EAS project ID, APNs credentials, and (when authenticated Expo push delivery is enabled) `EXPO_ACCESS_TOKEN`.
