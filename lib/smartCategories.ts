/**
 * Smart category suggestions from past spending and previous budgets.
 * "ML-based" = rule-based aggregation from historical data (no external ML service).
 */
import { supabase } from '@/lib/supabase';

export type SuggestedCategory = {
  name: string;
  suggestedAmount: number;
  source: 'previous_budget' | 'spending_avg' | 'both';
};

/** Get category suggestions from user's previous budgets (name + avg planned/spent) */
export async function getSmartCategorySuggestions(
  userId: string,
  totalAmount: number,
  limit = 12
): Promise<SuggestedCategory[]> {
  const { data: budgets } = await (supabase as any)
    .from('budgets')
    .select('id')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(6);
  const budgetIds = (budgets ?? []).map((b: { id: string }) => b.id);
  if (budgetIds.length === 0) return [];

  const { data: allCats } = await supabase
    .from('budget_categories')
    .select('name, planned_amount, spent_amount')
    .in('budget_id', budgetIds);

  const byName = new Map<string, { totals: number[]; counts: number }>();
  for (const c of allCats ?? []) {
    const cat = c as { name: string; planned_amount: number; spent_amount: number };
    const amt = cat.planned_amount > 0 ? cat.planned_amount : cat.spent_amount;
    if (!byName.has(cat.name)) byName.set(cat.name, { totals: [], counts: 0 });
    const ent = byName.get(cat.name)!;
    ent.totals.push(amt);
    ent.counts += 1;
  }

  const suggested: SuggestedCategory[] = [];
  for (const [name, { totals }] of byName) {
    const avg = totals.reduce((a, b) => a + b, 0) / totals.length;
    suggested.push({
      name,
      suggestedAmount: Math.round(avg),
      source: 'previous_budget',
    });
  }
  suggested.sort((a, b) => b.suggestedAmount - a.suggestedAmount);
  return suggested.slice(0, limit);
}

/** Get unspent amounts from previous budget by category name (for rollover) */
export async function getPreviousBudgetRollover(
  userId: string,
  currentStartDate: string
): Promise<{ name: string; unspent: number }[]> {
  const { data: prevBudgets } = await (supabase as any)
    .from('budgets')
    .select('id')
    .eq('user_id', userId)
    .lt('end_date', currentStartDate)
    .order('end_date', { ascending: false })
    .limit(1);
  const prev = (prevBudgets ?? [])[0] as { id: string } | undefined;
  if (!prev) return [];

  const { data: cats } = await supabase
    .from('budget_categories')
    .select('name, planned_amount, spent_amount')
    .eq('budget_id', prev.id);

  return (cats ?? []).map((c: { name: string; planned_amount: number; spent_amount: number }) => ({
    name: c.name,
    unspent: Math.max(0, c.planned_amount - c.spent_amount),
  })).filter((r: { unspent: number }) => r.unspent > 0);
}
