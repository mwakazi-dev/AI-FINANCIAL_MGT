/**
 * Safe wrapper for expo-speech-recognition.
 * No-ops when the native module isn't available (e.g. Expo Go).
 * Voice input works in dev builds: npx expo run:ios
 */
let SpeechMod: {
  ExpoSpeechRecognitionModule: {
    isRecognitionAvailable: () => Promise<boolean>;
    requestPermissionsAsync: () => Promise<{ granted: boolean }>;
    start: (o: { lang: string; interimResults: boolean; continuous: boolean }) => Promise<void>;
    stop: () => void;
  };
  useSpeechRecognitionEvent: (event: string, cb: (e: any) => void) => void;
} | null = null;

try {
  SpeechMod = require('expo-speech-recognition');
} catch {
  // Not available in Expo Go - requires dev build
}

export async function checkRecognitionAvailable(): Promise<boolean> {
  if (!SpeechMod?.ExpoSpeechRecognitionModule) return false;
  try {
    return await SpeechMod.ExpoSpeechRecognitionModule.isRecognitionAvailable();
  } catch {
    return false;
  }
}

export function useSpeechRecognitionEvent(event: string, callback: (e: any) => void): void {
  if (SpeechMod?.useSpeechRecognitionEvent) {
    SpeechMod.useSpeechRecognitionEvent(event, callback);
  }
}

export async function requestSpeechPermissions(): Promise<{ granted: boolean }> {
  if (!SpeechMod?.ExpoSpeechRecognitionModule) return { granted: false };
  try {
    return await SpeechMod.ExpoSpeechRecognitionModule.requestPermissionsAsync();
  } catch {
    return { granted: false };
  }
}

export async function startSpeechRecognition(options: { lang: string; interimResults: boolean; continuous: boolean }): Promise<void> {
  if (SpeechMod?.ExpoSpeechRecognitionModule) {
    await SpeechMod.ExpoSpeechRecognitionModule.start(options);
  }
}

export function stopSpeechRecognition(): void {
  SpeechMod?.ExpoSpeechRecognitionModule?.stop?.();
}
