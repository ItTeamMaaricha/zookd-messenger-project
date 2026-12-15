import { Alert, Platform } from 'react-native';

export interface DialogButton {
  text: string;
  style?: 'default' | 'cancel' | 'destructive';
  onPress?: () => void;
}

export interface DialogPayload {
  title: string;
  message?: string;
  buttons?: DialogButton[];
}

type DialogHandler = (payload: DialogPayload) => void;

let registeredHandler: DialogHandler | null = null;

export function registerDialogHandler(handler: DialogHandler | null): void {
  registeredHandler = handler;
}

/**
 * Cross-platform theme-aware dialog helper.
 * Renders via CustomDialogHost when mounted; falls back to native Alert / window.alert otherwise.
 */
export function showAlert(
  title: string,
  message?: string,
  buttons?: DialogButton[]
): void {
  if (registeredHandler) {
    registeredHandler({ title, message, buttons });
    return;
  }

  if (Platform.OS === 'web') {
    if (typeof window !== 'undefined' && typeof window.alert === 'function') {
      window.alert(message ? `${title}\n\n${message}` : title);
    }
    return;
  }

  Alert.alert(
    title,
    message,
    buttons?.map((b) => ({ text: b.text, style: b.style, onPress: b.onPress }))
  );
}
