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
 * Returns null if native Firebase Auth is unavailable (e.g. Expo Go or Web).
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

    const confirmation = await auth().signInWithPhoneNumber(e164Phone);
    return {
      confirm: async (otpCode: string): Promise<string> => {
        const credential = await confirmation.confirm(otpCode.trim());
        const user = credential?.user || auth().currentUser;
        if (!user) {
          throw new Error('Firebase verification succeeded but no user token was returned.');
        }
        const idToken = await user.getIdToken(true);
        // Sign out of Firebase client session after minting our Zookd JWT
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
