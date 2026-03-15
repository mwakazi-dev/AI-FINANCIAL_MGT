/**
 * Shared budgets: share links, join by token, list/remove members.
 */
import { supabase } from '@/lib/supabase';
import * as Linking from 'expo-linking';

export type BudgetMember = {
  id: string;
  budget_id: string;
  user_id: string;
  role: 'owner' | 'member';
  joined_at: string;
  email?: string;
  full_name?: string;
};

/** Get share link for a budget (uses share_token). */
export async function getShareLink(budgetId: string): Promise<{ link: string; token: string } | null> {
  const { data, error } = await (supabase as any)
    .from('budgets')
    .select('share_token')
    .eq('id', budgetId)
    .single();
  if (error || !data?.share_token) return null;
  const base = Linking.createURL('');
  const path = base.replace(/\/?$/, '') + `/budget/share/${data.share_token}`;
  return { link: path, token: data.share_token };
}

/** Regenerate share token (invalidates previous link). Owner only. */
export async function regenerateShareToken(
  _userId: string,
  budgetId: string
): Promise<{ token: string | null; error: string | null }> {
  const { data, error } = await (supabase as any).rpc('regenerate_budget_share_token', {
    budget_id_input: budgetId,
  });
  if (error) return { token: null, error: error.message };
  const result = data as { ok?: boolean; share_token?: string; error?: string };
  if (!result?.ok) return { token: null, error: result.error ?? 'Failed' };
  return { token: result.share_token ?? null, error: null };
}

/** Join a budget by share token (call when user opens share link). */
export async function joinBudgetByToken(
  token: string
): Promise<{ ok: boolean; budgetId?: string; error?: string }> {
  const { data, error } = await (supabase as any).rpc('join_budget_by_token', {
    token_input: token,
  });
  if (error) return { ok: false, error: error.message };
  const result = data as { ok?: boolean; error?: string; budget_id?: string };
  if (!result?.ok) return { ok: false, error: result.error ?? 'Failed to join' };
  return { ok: true, budgetId: result.budget_id };
}

/** List members of a budget (owner + members). Requires access. */
export async function listBudgetMembers(budgetId: string): Promise<BudgetMember[]> {
  const { data: members, error: membersErr } = await (supabase as any)
    .from('budget_members')
    .select('id, budget_id, user_id, role, joined_at')
    .eq('budget_id', budgetId);
  if (membersErr || !members?.length) {
    const { data: budget } = await (supabase as any)
      .from('budgets')
      .select('user_id')
      .eq('id', budgetId)
      .single();
    if (budget) {
      return [{ id: '', budget_id: budgetId, user_id: budget.user_id, role: 'owner', joined_at: '' } as BudgetMember];
    }
    return [];
  }
  const ids = [...new Set([...(members as { user_id: string }[]).map((m) => m.user_id)])];
  const { data: profiles } = await (supabase as any)
    .from('profiles')
    .select('id, email, full_name')
    .in('id', ids);
  const profileMap = new Map((profiles ?? []).map((p: { id: string; email?: string; full_name?: string }) => [p.id, p]));
  const ownerId = (await (supabase as any).from('budgets').select('user_id').eq('id', budgetId).single()).data?.user_id;
  const result: BudgetMember[] = [
    ...(ownerId ? [{ id: 'owner', budget_id: budgetId, user_id: ownerId, role: 'owner' as const, joined_at: '', ...profileMap.get(ownerId) }] : []),
    ...(members as BudgetMember[]).filter((m) => m.user_id !== ownerId).map((m) => ({
      ...m,
      ...profileMap.get(m.user_id),
    })),
  ];
  return result;
}

/** Remove a member from a budget. Only owner can remove. */
export async function removeBudgetMember(
  ownerUserId: string,
  budgetId: string,
  memberUserId: string
): Promise<boolean> {
  const { data: budget } = await (supabase as any)
    .from('budgets')
    .select('user_id')
    .eq('id', budgetId)
    .single();
  if (budget?.user_id !== ownerUserId) return false;
  const { error } = await (supabase as any)
    .from('budget_members')
    .delete()
    .eq('budget_id', budgetId)
    .eq('user_id', memberUserId);
  return !error;
}
