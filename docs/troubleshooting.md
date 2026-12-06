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
6. **Expo Mobile Web (`http://localhost:8081`) returning JSON manifest or SSR `Cannot pipe to a closed or destroyed stream`**:
   `apps/mobile/app.json` must include `"web"` in `"platforms"` (`["ios", "android", "web"]`) so Metro serves HTML instead of the Expo Go JSON manifest, and `"web.output": "single"` so Expo Router uses client-side rendering instead of Node SSR (`expo-router/node/render.js`). `apps/mobile/lib/e2eeMobile.ts` also falls back to `localStorage` when `Platform.OS === 'web'` and chunks native `expo-secure-store` entries cleanly at `1,800` characters.
7. **Expo CLI `TypeError: fetch failed` / Metro Watcher `ENOENT` on pnpm monorepo**:
   `apps/mobile/scripts/start-expo.mjs` sets `NODE_OPTIONS="--dns-result-order=ipv4first --no-network-family-autoselection"`, downloads `Expo-Go-2.32.20.apk` via `curl -4` (accepting manifest `versionName=2.32.19` and `2.32.20`), and sets `EXPO_OFFLINE=1` when Expo Go is already present on Android. `apps/mobile/metro.config.js` limits `watchFolders` and excludes `.pnpm` staging directories (`.*_pacquet-stage_.*`, `.*\.tmp.*`) from Metro watching.
