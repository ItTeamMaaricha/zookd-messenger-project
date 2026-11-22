# Deployment & Infrastructure Guide

## Docker Compose Production Stack
Infrastructure components are containerized in `infrastructure/docker/docker-compose.yml`:

```bash
# Start PostgreSQL, Redis, MinIO, and Coturn TURN server
docker compose -f infrastructure/docker/docker-compose.yml up -d
```

### Services & Ports
- **PostgreSQL 16**: Port 5432
- **Redis 7**: Port 6379
- **MinIO S3**: Ports 9000 (API) & 9001 (Console)
- **Coturn STUN/TURN**: Port 3478 (UDP/TCP), 5349 (TLS)

## Building Applications

### 1. Backend Service
```bash
cd backend
pnpm build
node dist/server.js
```

### 2. Web Application
```bash
cd apps/web
pnpm build
# Outputs optimized static bundle to dist/
```

### 3. Mobile Native Builds (Android & iOS)
Using Expo Application Services (EAS):
```bash
cd apps/mobile

# Build Android APK / AAB
npx eas-cli build --platform android --profile preview

# Build iOS IPA
npx eas-cli build --platform ios --profile preview
```
For local Android builds:
```bash
npx expo run:android
```
For local iOS builds (requires macOS & Xcode):
```bash
npx expo run:ios
```

