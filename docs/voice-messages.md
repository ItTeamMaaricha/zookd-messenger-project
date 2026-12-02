# Encrypted Voice Messages

## Web Implementation (`apps/web/src/components/chat/ChatWindow.tsx`)
1. **Recording**: Clicking the microphone icon requests `navigator.mediaDevices.getUserMedia({ audio: true })` and records via `MediaRecorder` (`audio/webm;codecs=opus` when supported).
2. **Controls**:
   - Live recording timer (`MM:SS`).
   - **Lock**: Keeps recording locked open cleanly.
   - **Cancel / Discard**: Stops stream tracks and discards buffered chunks.
   - **Preview**: Stops recording and renders an inline `<audio controls>` preview before sending.
   - **Send**: Encrypts the recorded audio blob locally with `encryptAttachmentBytes()` (`AES-256-GCM`), uploads the encrypted blob to `/api/v1/media/upload`, and sends a `MessageType.VOICE` E2EE envelope containing `{ durationSeconds, waveform, mediaKeyB64, ivB64, ciphertextSha256B64 }`.
3. **Playback (`EncryptedVoicePlayer`)**:
   - Downloads and decrypts the `.enc` audio blob on demand (cached in memory).
   - Renders waveform bars, Play/Pause button, duration, and **`1x` / `1.5x` / `2x`** playback speed cycling.

## Mobile Note (`apps/mobile`)
- `expo-av` is installed in `apps/mobile/package.json` for native audio recording/playback and `RECORD_AUDIO` is declared in `app.json`; mobile voice recording UI is ready to be wired to `mobileE2ee` + `expo-av` in a native/dev-client build.
