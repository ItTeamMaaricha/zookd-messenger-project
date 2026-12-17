# Zookd Messenger — Mobile Client (`zookd-messenger-mobile`)

Cross-platform Android, iOS, and Web mobile client for **Zookd Messenger**, engineered with **React Native**, **Expo SDK 52**, **Expo Router**, **`expo-secure-store` + `MobileE2eeManager` (`@noble/*` E2EE)**, **Socket.IO**, **WebRTC Audio Calling**, and **Google Firebase Phone Auth**.

---

## Monorepo, Security & Emulator Setup

- **Metro Monorepo Resolution**: `metro.config.js` configures targeted `watchFolders`, `unstable_enableSymlinks`, `.pnpm` staging `blockList` rules, and `nodeModulesPaths` for both `apps/mobile/node_modules` and the monorepo root `node_modules` so `pnpm dev:mobile` works reliably.
- **Mobile E2EE Key Storage**: `lib/e2eeMobile.ts` (`MobileE2eeManager`, initialized with `react-native-get-random-values`) stores device identity keys, Double Ratchet state, and Group Sender Keys inside encrypted hardware-backed storage (`expo-secure-store` with automatic 1,800-char chunking) and `localStorage` fallback when running on Web.
- **Automatic Android Emulator Host Mapping**: In `lib/app-services.ts`, `resolveHostUrl()` automatically converts `localhost` URLs to `10.0.2.2` when running on Android emulators (`Platform.OS === 'android'`), allowing seamless local backend connectivity.
- **Native Calling & Incoming Calls**: Native `react-native-webrtc` and background audio require an **EAS Development Build** or standalone native build (not Expo Go). Android incoming calls use FCM HTTP v1 and Android CallStyle notifications via `plugins/withIncomingCallNotifications.js`; the generated native Firebase service must be included in the installed build. This app does not currently integrate Android Telecom `ConnectionService` or iOS CallKit/PushKit.
- **Centralized Branding**: Edit `components/BrandLogo.tsx` (powered by `@messenger/shared` `BRAND_CONFIG`) to customize the mobile brand lockup and icon.

---

## Environment Configuration (`apps/mobile/.env`)

```env
# Local Backend (auto-resolves localhost -> 10.0.2.2 on Android emulator)
EXPO_PUBLIC_API_URL=http://localhost:4000/api/v1
EXPO_PUBLIC_SOCKET_URL=http://localhost:4000

# Or target the hosted Render backend:
# EXPO_PUBLIC_API_URL=https://zookd-messenger-api.onrender.com/api/v1
# EXPO_PUBLIC_SOCKET_URL=https://zookd-messenger-api.onrender.com
```

### Firebase Native Setup
- Android config file: `apps/mobile/google-services.json` (package: `com.zookd.messenger` in `app.json`).
- Backend Android push: set `FCM_SERVICE_ACCOUNT_JSON` to a Firebase service-account JSON with FCM send access. Store it as a backend deployment secret; never add it to this app or source control. Android registers native FCM tokens directly, so an EAS project ID is not needed for Android push.
- Android 13+ requires notification permission. Android 14+ can restrict full-screen notifications; enable full-screen notifications for Zookd Messenger in system settings to get the lock-screen incoming-call screen. The CallStyle notification still exposes answer/decline actions when full-screen launch is unavailable.
- iOS continues to use Expo/APNs push credentials and requires the EAS project ID and APNs setup.

---

## Running Locally & Building

```bash
# Start Expo Metro bundler (from monorepo root)
pnpm dev:mobile

# Auto-setup ADB reverse + Expo Go SDK 52 + open on running Android emulator directly
pnpm dev:mobile:android

# Native dev builds
npx expo run:android
npx expo run:ios

# Production APK / AAB build via EAS
npx eas-cli build --platform android --profile preview
```

> **Android Emulator Note**: `apps/mobile/scripts/start-expo.mjs` sets `EXPO_NO_DOCTOR=1` and `EXPO_NO_DEPENDENCY_VALIDATION=1` (preventing `@expo/cli` Node 22+/26 `Body is unusable` fetch crashes), auto-launches your first AVD if none is running, forwards ports `8081` & `4000` over `adb reverse`, and installs `Expo-Go-2.32.20.apk` via `curl` if Expo Go is missing.
