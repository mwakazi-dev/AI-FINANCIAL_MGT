/**
 * Family / shared access: create read-only dashboard share links.
 */
import { supabase } from '@/lib/supabase';
import * as Linking from 'expo-linking';

export async function getFamilyShareLink(userId: string): Promise<{ link: string; token: string } | null> {
  const { data: existing } = await (supabase as any)
    .from('family_shares')
    .select('share_token, expires_at')
    .eq('user_id', userId)
    .gte('expires_at', new Date().toISOString())
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (existing?.share_token) {
    const base = Linking.createURL('');
    const path = base.replace(/\/?$/, '') + `/family/share/${existing.share_token}`;
    return { link: path, token: existing.share_token };
  }

  const { data: created, error } = await (supabase as any)
    .from('family_shares')
    .insert({ user_id: userId, expires_at: new Date(Date.now() + 90 * 24 * 60 * 60 * 1000).toISOString() })
    .select('share_token')
    .single();

  if (error || !created?.share_token) return null;
  const base = Linking.createURL('');
  const path = base.replace(/\/?$/, '') + `/family/share/${created.share_token}`;
  return { link: path, token: created.share_token };
}
