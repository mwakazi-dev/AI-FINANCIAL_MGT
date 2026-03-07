/**
 * Start Paystack checkout (subscribe) or subscription manage link (restore / manage).
 * Calls Edge Functions directly with fetch so we always send the auth token and read the real error.
 */
import { supabase } from '@/lib/supabase';
import * as Linking from 'expo-linking';

const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL ?? '';
const SUPABASE_ANON_KEY = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? '';

export type PlanInterval = 'monthly' | 'yearly';

export interface CheckoutResult {
  url?: string;
  error?: string;
}

async function callEdgeFunction(
  name: string,
  accessToken: string,
  extraBody?: Record<string, unknown>
): Promise<CheckoutResult> {
  const url = `${SUPABASE_URL}/functions/v1/${name}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
      apikey: SUPABASE_ANON_KEY,
    },
    body: JSON.stringify({ access_token: accessToken, ...extraBody }),
  });
  const body = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
  if (!res.ok) {
    return { error: body.error || `Request failed (${res.status})` };
  }
  if (body.error) return { error: body.error };
  if (!body.url) return { error: 'No URL returned' };
  return { url: body.url };
}

/** Get Paystack checkout URL for subscription. Open in browser. */
export async function createCheckoutSession(
  interval: PlanInterval = 'monthly'
): Promise<CheckoutResult> {
  const { data: sessionData } = await supabase.auth.getSession();
  const token = sessionData.session?.access_token;
  if (!token) {
    return { error: 'Please sign in to subscribe' };
  }
  const callback_url = Linking.createURL('payment-complete');
  return callEdgeFunction('create-checkout-session', token, { interval, callback_url });
}

/** Get Paystack subscription manage URL (restore / update card). Open in browser. */
export async function createPortalSession(): Promise<CheckoutResult> {
  const { data: sessionData } = await supabase.auth.getSession();
  const token = sessionData.session?.access_token;
  if (!token) {
    return { error: 'Please sign in to restore your subscription' };
  }
  return callEdgeFunction('create-portal-session', token);
}
