import { Platform } from 'react-native';

export interface MobileFirebaseConfirmation {
  confirm: (otpCode: string) => Promise<string>;
}

let pendingConfirmation: MobileFirebaseConfirmation | null = null;

export function setPendingFirebaseConfirmation(conf: MobileFirebaseConfirmation | null) {
  pendingConfirmation = conf;
}

export function getPendingFirebaseConfirmation(): MobileFirebaseConfirmation | null {
  return pendingConfirmation;
}

export function clearPendingFirebaseConfirmation() {
  pendingConfirmation = null;
}

/**
 * Sends a real SMS OTP via native @react-native-firebase/auth on Android/iOS.
 * Includes a timeout so reCAPTCHA/Play Integrity never leaves the app stuck on a white screen,
 * and returns null to allow backend SMS/dev-OTP fallback when Firebase client auth isn't authorized.
 */
export async function sendMobileFirebaseOtp(
  e164Phone: string
): Promise<MobileFirebaseConfirmation | null> {
  if (Platform.OS === 'web') return null;

  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const authModule = require('@react-native-firebase/auth');
    const auth = authModule?.default || authModule;
    if (typeof auth !== 'function') return null;

    const confirmation = await Promise.race([
      auth().signInWithPhoneNumber(e164Phone),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('FIREBASE_OTP_TIMEOUT')), 12000)
      ),
    ]);

    return {
      confirm: async (otpCode: string): Promise<string> => {
        const credential = await confirmation.confirm(otpCode.trim());
        const user = credential?.user || auth().currentUser;
        if (!user) {
          throw new Error('Firebase verification succeeded but no user token was returned.');
        }
        const idToken = await user.getIdToken(true);
        await auth()
          .signOut()
          .catch(() => {});
        return idToken;
      },
    };
  } catch (err: any) {
    const code = err?.code || '';
    if (
      code === 'auth/invalid-phone-number' ||
      code === 'auth/too-many-requests' ||
      code === 'auth/quota-exceeded'
    ) {
      throw err;
    }
    return null;
  }
}
