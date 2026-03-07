/**
 * Start Paystack checkout (subscribe) or subscription manage link (restore / manage).
 * Requires Supabase Edge Functions: create-checkout-session, create-portal-session.
 */
import { supabase } from '@/lib/supabase';

export interface CheckoutResult {
  url?: string;
  error?: string;
}

async function getInvokeErrorBody(error: unknown): Promise<string | null> {
  const err = error as { context?: Response };
  if (err?.context && typeof (err.context as Response).json === 'function') {
    try {
      const body = (await (err.context as Response).json()) as { error?: string };
      return body?.error ?? null;
    } catch {
      return null;
    }
  }
  return null;
}

/** Get Paystack checkout URL for subscription. Open in browser. */
export async function createCheckoutSession(): Promise<CheckoutResult> {
  const { data: sessionData } = await supabase.auth.getSession();
  const token = sessionData.session?.access_token;
  if (!token) {
    return { error: 'Please sign in to subscribe' };
  }
  const { data, error } = await supabase.functions.invoke<{ url?: string; error?: string }>(
    'create-checkout-session',
    { method: 'POST', headers: { Authorization: `Bearer ${token}` } }
  );
  if (error) {
    const bodyError = await getInvokeErrorBody(error);
    return { error: bodyError || error.message };
  }
  if (data?.error) return { error: data.error };
  if (!data?.url) return { error: 'No checkout URL returned' };
  return { url: data.url };
}

/** Get Paystack subscription manage URL (restore / update card). Open in browser. */
export async function createPortalSession(): Promise<CheckoutResult> {
  const { data: sessionData } = await supabase.auth.getSession();
  const token = sessionData.session?.access_token;
  if (!token) {
    return { error: 'Please sign in to restore your subscription' };
  }
  const { data, error } = await supabase.functions.invoke<{ url?: string; error?: string }>(
    'create-portal-session',
    { method: 'POST', headers: { Authorization: `Bearer ${token}` } }
  );
  if (error) {
    const bodyError = await getInvokeErrorBody(error);
    return { error: bodyError || error.message };
  }
  if (data?.error) return { error: data.error };
  if (!data?.url) return { error: 'No portal URL returned' };
  return { url: data.url };
}
