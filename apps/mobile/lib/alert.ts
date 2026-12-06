import { Alert, Platform } from 'react-native';

/**
 * Cross-platform alert helper.
 * React Native Web implements Alert.alert as a no-op, so we fall back to
 * window.alert on web while keeping native Alert.alert on iOS and Android.
 */
export function showAlert(title: string, message?: string): void {
  if (Platform.OS === 'web') {
    if (typeof window !== 'undefined' && typeof window.alert === 'function') {
      window.alert(message ? `${title}\n\n${message}` : title);
    }
    return;
  }
  Alert.alert(title, message);
}
