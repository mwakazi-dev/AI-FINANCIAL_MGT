/**
 * Share reports with advisors: generate read-only links.
 */
import { supabase } from '@/lib/supabase';
import * as Linking from 'expo-linking';

export async function getReportShareLink(userId: string): Promise<{ link: string; token: string } | null> {
  const { data: existing } = await (supabase as any)
    .from('report_shares')
    .select('share_token, expires_at')
    .eq('user_id', userId)
    .gte('expires_at', new Date().toISOString())
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (existing?.share_token) {
    const base = Linking.createURL('');
    const path = base.replace(/\/?$/, '') + `/reports/share/${existing.share_token}`;
    return { link: path, token: existing.share_token };
  }

  const { data: created, error } = await (supabase as any)
    .from('report_shares')
    .insert({ user_id: userId, expires_at: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString() })
    .select('share_token')
    .single();

  if (error || !created?.share_token) return null;
  const base = Linking.createURL('');
  const path = base.replace(/\/?$/, '') + `/reports/share/${created.share_token}`;
  return { link: path, token: created.share_token };
}

/** Fetch report share by token (for unauthenticated advisor view). Uses service/client that bypasses RLS or a public RPC. */
export async function getReportShareByToken(
  token: string
): Promise<{ userId: string; expiresAt: string } | null> {
  const { data, error } = await (supabase as any)
    .from('report_shares')
    .select('user_id, expires_at')
    .eq('share_token', token)
    .single();

  if (error || !data) return null;
  if (new Date(data.expires_at) < new Date()) return null;
  return { userId: data.user_id, expiresAt: data.expires_at };
}
