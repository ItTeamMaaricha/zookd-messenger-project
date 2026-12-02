# Troubleshooting Guide

1. **Windows `npx prisma` `Cannot find module .../prisma/build/index.js`**:
   Use `pnpm exec prisma ...` (fixed in `scripts/dev.ps1`) instead of `npx prisma ...`.
2. **PostgreSQL `P1000` authentication error on `localhost:5432`**:
   System PostgreSQL on Windows listens on `5432` with superuser `postgres`. Point `.env` / `backend/.env` to `localhost:5433` and run `pnpm dev:win` / `pnpm dev:backend:win` so `scripts/ensure-db.ps1` manages the isolated `messenger` cluster on port `5433`.
3. **Prisma `EPERM: operation not permitted` on `query_engine-windows.dll.node`**:
   Stop running backend Node processes (`tsx watch` / `tsserver`) locking the native Prisma DLL before running `prisma generate`.
4. **LiveKit SFU Group Call Error (`LiveKit SFU is not configured`)**:
   Start LiveKit (`docker compose -f infrastructure/docker/docker-compose.yml up -d livekit`) and configure `LIVEKIT_URL`, `LIVEKIT_API_KEY`, and `LIVEKIT_API_SECRET` in `backend/.env`.
5. **Mobile WebRTC / Background Calling**:
   `react-native-webrtc`, CallKit, and Android Telecom require an EAS Development Build (`eas build` / `expo run:android` / `expo run:ios`), not Expo Go.
