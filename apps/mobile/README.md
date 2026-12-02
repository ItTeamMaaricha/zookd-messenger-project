# Zookd Messenger — Mobile Client (`zookd-messenger-mobile`)

Cross-platform Android, iOS, and Web mobile client for **Zookd Messenger**, engineered with **React Native**, **Expo SDK 52**, **Expo Router**, **Socket.IO**, **WebRTC Audio Calling**, and **Google Firebase Phone Auth**.

---

## Monorepo & Emulator Setup

- **Metro Monorepo Resolution**: `metro.config.js` configures `watchFolders` and `nodeModulesPaths` for both `apps/mobile/node_modules` and the monorepo root `node_modules` so `pnpm dev:mobile` works reliably.
- **Automatic Android Emulator Host Mapping**: In `app/_layout.tsx`, `resolveHostUrl()` automatically converts `localhost` URLs to `10.0.2.2` when running on Android emulators (`Platform.OS === 'android'`), allowing seamless local backend connectivity.
- **Centralized Branding**: Edit `components/BrandLogo.tsx` (powered by `@messenger/shared` `BRAND_CONFIG`) to customize the mobile brand lockup and icon.

---

## Environment Configuration (`apps/mobile/.env`)

```env
# Local Backend (auto-resolves localhost -> 10.0.2.2 on Android emulator)
EXPO_PUBLIC_API_URL=http://localhost:4000/api/v1
EXPO_PUBLIC_SOCKET_URL=http://localhost:4000

# Or target the hosted Render backend:
# EXPO_PUBLIC_API_URL=https://zookd-messenger-project.onrender.com/api/v1
# EXPO_PUBLIC_SOCKET_URL=https://zookd-messenger-project.onrender.com
```

### Firebase Native Setup
- Android config file: `apps/mobile/google-services.json` (package: `com.zookd.messenger` in `app.json`).

---

## Running Locally & Building

```bash
# Start Expo Metro bundler (from monorepo root)
pnpm dev:mobile

# Or inside apps/mobile
npx expo start --android
npx expo start --ios

# Native dev builds
npx expo run:android
npx expo run:ios

# Production APK / AAB build via EAS
npx eas-cli build --platform android --profile preview
```
