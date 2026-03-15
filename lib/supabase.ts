import 'react-native-url-polyfill/auto';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';
import type { Database } from '@/types/database';

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL ?? '';
const supabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? '';

/** For debugging: project ref from URL (e.g. xmryvjnvnfhsxmqdfuju). Empty if URL not set. */
export function getSupabaseProjectRef(): string {
  if (!supabaseUrl) return '';
  try {
    const u = new URL(supabaseUrl);
    return u.hostname.split('.')[0] ?? '';
  } catch {
    return '';
  }
}

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);

const storageAdapter = {
  getItem: async (key: string) => {
    try {
      return (await AsyncStorage.getItem(key)) ?? null;
    } catch {
      return null;
    }
  },
  setItem: async (key: string, value: string) => {
    try {
      await AsyncStorage.setItem(key, value);
    } catch {
      // ignore
    }
  },
  removeItem: async (key: string) => {
    try {
      await AsyncStorage.removeItem(key);
    } catch {
      // ignore
    }
  },
};

export const supabase = createClient<Database>(supabaseUrl, supabaseAnonKey, {
  auth: {
    storage: storageAdapter,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
});

/**
 * Call this before any authenticated insert/update/delete when the session
 * may not have been loaded from AsyncStorage yet (e.g. version mismatch).
 * Pass the session from AuthContext's `session` state.
 */
export async function ensureSession(
  session: import('@supabase/supabase-js').Session | null
): Promise<boolean> {
  if (!session) return false;
  const { data: current } = await supabase.auth.getSession();
  if (!current.session) {
    await supabase.auth.setSession({
      access_token: session.access_token,
      refresh_token: session.refresh_token,
    });
  }
  return true;
}
