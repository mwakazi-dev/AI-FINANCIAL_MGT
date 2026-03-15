import * as Linking from 'expo-linking';

/** Auth callback path used for email verification and password reset links. */
export const AUTH_CALLBACK_PATH = 'auth/callback';

export type AuthResponseParams = {
  access_token: string;
  refresh_token: string;
  type?: string;
};

/**
 * Returns the URL to use as redirect for Supabase auth (signup confirmation, password reset).
 * Add this exact URL to Supabase Dashboard → Authentication → URL Configuration → Redirect URLs.
 * Example: aifinancialmgt://auth/callback
 */
export function getAuthCallbackUrl(): string {
  return Linking.createURL(AUTH_CALLBACK_PATH);
}

/**
 * Parses Supabase auth redirect URL (hash fragment: #access_token=...&refresh_token=...&type=...).
 * Returns params or null if URL is not an auth callback or missing tokens.
 */
export function parseAuthResponseFromUrl(url: string): AuthResponseParams | null {
  if (!url) return null;
  const hashIndex = url.indexOf('#');
  const queryIndex = url.indexOf('?');
  const fragment = hashIndex >= 0 ? url.slice(hashIndex + 1) : '';
  const query = queryIndex >= 0 ? url.slice(queryIndex + 1, hashIndex >= 0 ? hashIndex : undefined) : '';
  const paramsString = fragment || query;
  if (!paramsString) return null;

  const params = new URLSearchParams(paramsString);
  const access_token = params.get('access_token');
  const refresh_token = params.get('refresh_token');
  if (!access_token) return null;

  return {
    access_token,
    refresh_token: refresh_token ?? '',
    type: params.get('type') ?? undefined,
  };
}

/**
 * Returns true if the URL looks like our auth callback (for signup/recovery).
 */
export function isAuthCallbackUrl(url: string): boolean {
  if (!url) return false;
  try {
    const parsed = Linking.parse(url);
    const path = parsed.path ?? '';
    return path.includes('auth/callback') || path.includes('auth%2Fcallback');
  } catch {
    return url.includes('auth/callback') || url.includes('auth%2Fcallback');
  }
}
