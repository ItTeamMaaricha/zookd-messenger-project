# Encrypted Voice Messages

## Web Implementation (`apps/web/src/components/chat/ChatWindow.tsx`)
1. **Recording**: Clicking the microphone icon requests `navigator.mediaDevices.getUserMedia({ audio: true })` and records via `MediaRecorder` (`audio/webm;codecs=opus` when supported).
2. **Controls**:
   - Live recording timer (`MM:SS`).
   - **Lock**: Keeps recording locked open cleanly.
   - **Cancel / Discard**: Stops stream tracks and discards buffered chunks.
   - **Preview**: Stops recording and renders an inline `<audio controls>` preview before sending.
   - **Send**: Encrypts the recorded audio blob locally with `encryptAttachmentBytes()` (`AES-256-GCM`), uploads the encrypted blob to `/api/v1/media/upload`, and sends a `MessageType.VOICE` E2EE envelope containing `{ durationSeconds, waveform, mediaKeyB64, ivB64, ciphertextSha256B64 }`.
3. **Interactive Waveform Playback (`EncryptedVoicePlayer`)**:
   - Supports both E2EE `.enc` voice notes (decrypted on demand and cached in memory) and unencrypted audio fallbacks.
   - Renders **24 centered capsule waveform bars** with a live playhead indicator, **click/drag scrubbing** (`seekByClientX`), live elapsed/total `MM:SS` duration, Play/Pause button, and **`1x` / `1.5x` / `2x`** playback speed cycling.

## Mobile Implementation (`apps/mobile/app/chat/[id].tsx`)
- **Recording**: Uses `expo-av` (`Audio.Recording.createAsync`) on iOS/Android and `MediaRecorder` on Expo Web (`localhost:8081`), generating a 24-bar `waveform` and `durationSeconds` alongside adaptive E2EE/plain upload.
- **Interactive Waveform Playback (`MobileVoicePlayer`)**: Renders **24 centered capsule waveform bars** with a visible draggable scrubber knob and `PanResponder` tap/drag seeking (`seekByRatio` via `sound.setPositionAsync` on native and `audio.currentTime` on web), live elapsed/total `MM:SS` counter, Play/Pause button, and **`1x` / `1.5x` / `2x`** playback speed toggle.
