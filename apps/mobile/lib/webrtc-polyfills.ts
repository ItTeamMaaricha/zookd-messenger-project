import { NativeModules, Platform } from 'react-native';

// Hermes / React Native does not define global DOMException by default, which
// livekit-client checks at module evaluation time.
if (typeof (globalThis as any).DOMException === 'undefined') {
  (globalThis as any).DOMException = class DOMException extends Error {
    name: string;
    constructor(message = '', name = 'Error') {
      super(message);
      this.name = name;
    }
  };
}

// Only load @livekit/react-native when the native WebRTCModule is compiled into the binary
// (prevents Expo Go from throwing "WebRTC native module not found" on import).
if (Platform.OS !== 'web' && (NativeModules?.LKRNWebRTCModule || NativeModules?.WebRTCModule)) {
  try {
    const { registerGlobals } = require('@livekit/react-native');
    registerGlobals();
  } catch {}
}
