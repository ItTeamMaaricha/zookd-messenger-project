import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  RecaptchaVerifier,
  signInWithPhoneNumber,
  ConfirmationResult,
} from 'firebase/auth';

// Your web app's Firebase configuration
export const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || 'AIzaSyAvq8OoqFWBZ8jMl6AcT3cEPoPetCxl5VY',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || 'zookd-messenger.firebaseapp.com',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || 'zookd-messenger',
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || 'zookd-messenger.firebasestorage.app',
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '999778499675',
  appId: import.meta.env.VITE_FIREBASE_APP_ID || '1:999778499675:web:36a8d0ce8cde169ea8137e',
  measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID || 'G-EE2EFGG4LF',
};

// Initialize Firebase
export const firebaseApp = getApps().length === 0 ? initializeApp(firebaseConfig) : getApp();
export const firebaseAuth = getAuth(firebaseApp);

let recaptchaVerifier: RecaptchaVerifier | null = null;

/**
 * Initializes or retrieves an invisible reCAPTCHA verifier attached to a button or container
 */
export function getOrCreateRecaptchaVerifier(containerId: string): RecaptchaVerifier {
  if (typeof window === 'undefined') {
    throw new Error('reCAPTCHA can only be initialized in the browser');
  }

  if (recaptchaVerifier) {
    try {
      recaptchaVerifier.clear();
    } catch {
      // ignore
    }
  }

  recaptchaVerifier = new RecaptchaVerifier(firebaseAuth, containerId, {
    size: 'invisible',
    callback: () => {
      // reCAPTCHA solved
    },
    'expired-callback': () => {
      // reCAPTCHA expired
    },
  });

  return recaptchaVerifier;
}

/**
 * Sends a real SMS verification code via Google Firebase Phone Auth
 */
export async function sendFirebaseOtp(
  phoneNumber: string,
  verifier: RecaptchaVerifier
): Promise<ConfirmationResult> {
  return signInWithPhoneNumber(firebaseAuth, phoneNumber, verifier);
}
