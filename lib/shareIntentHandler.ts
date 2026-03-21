/**
 * Android Share Intent helper.
 * When another app shares plain text to Valmo, React Native Linking fires with:
 *   aifinancialmgt://share?text=<encoded>
 *
 * This module provides a typed helper to parse that URL, and a utility
 * that the Expo Linking handler in _layout.tsx can call to check whether
 * an incoming URL is a share intent.
 */

import * as Linking from 'expo-linking';

/** Returns the shared plain text if the URL is a Valmo share intent, else null. */
export function extractShareIntentText(url: string): string | null {
  try {
    const { path, queryParams } = Linking.parse(url);
    if (path !== 'share') return null;
    const raw = queryParams?.text;
    if (!raw) return null;
    return decodeURIComponent(String(raw));
  } catch {
    return null;
  }
}
