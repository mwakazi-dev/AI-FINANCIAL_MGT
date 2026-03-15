/**
 * Home / Dashboard insights: financial health score and proactive tips.
 */

import { supabase } from '@/lib/supabase';

export type HomeInsightsData = {
  healthScore: number;
  healthLabel: 'excellent' | 'good' | 'fair' | 'needs_attention';
  insights: string[];
  budgetStreak: number;
};

/**
 * Compute a 0-100 financial health score from budget adherence, balance, goals, and setup.
 */
export async function getHomeInsights(userId: string, currency: string): Promise<HomeInsightsData> {
  const today = new Date().toISOString().slice(0, 10);

  const [
    { data: budgets },
    { data: goals },
    { data: profile },
  ] = await Promise.all([
    (supabase as any).from('budgets').select('id, start_date, end_date, total_amount').eq('user_id', userId),
    (supabase as any).from('goals').select('id, status, target_amount, completed_at, period_value').eq('user_id', userId),
    (supabase as any).from('profiles').select('monthly_income').eq('id', userId).single(),
  ]);

  const budgetList = (budgets ?? []) as { id: string; start_date: string; end_date: string | null; total_amount: number }[];
  const goalList = (goals ?? []) as { id: string; status: string; target_amount: number | null; completed_at: string | null; period_value: string }[];
  const monthlyIncome = (profile as { monthly_income?: number })?.monthly_income ?? 0;

  // Current month budget
  const currentBudget = budgetList.find(
    (b) => b.start_date <= today && (b.end_date == null || b.end_date >= today)
  );

  let totalPlanned = 0;
  let totalSpent = 0;
  let categoriesOnTrack = 0;
  let categoriesTotal = 0;
  let overspentCategory: { name: string; spent: number; planned: number } | null = null;

  if (currentBudget) {
    const { data: cats } = await supabase
      .from('budget_categories')
      .select('name, planned_amount, spent_amount')
      .eq('budget_id', currentBudget.id);
    const catList = (cats ?? []) as { name: string; planned_amount: number; spent_amount: number }[];
    for (const c of catList) {
      totalPlanned += c.planned_amount;
      totalSpent += c.spent_amount;
      categoriesTotal++;
      if (c.planned_amount > 0) {
        if (c.spent_amount <= c.planned_amount) categoriesOnTrack++;
        else if (!overspentCategory || c.spent_amount - c.planned_amount > overspentCategory.spent - overspentCategory.planned) {
          overspentCategory = { name: c.name, spent: c.spent_amount, planned: c.planned_amount };
        }
      }
    }
  }

  // Accounts balance
  const { data: accs } = await (supabase as any).from('bank_accounts').select('balance').eq('user_id', userId);
  const totalBalance = (accs ?? []).reduce((s: number, a: { balance: number }) => s + a.balance, 0);
  const accountCount = (accs ?? []).length;

  const activeGoals = goalList.filter((g) => g.status === 'active');
  const completedGoals = goalList.filter((g) => g.status === 'completed');
  const currentYear = new Date().getFullYear().toString();
  const completedThisYear = completedGoals.filter((g) => g.period_value?.startsWith(currentYear));

  // ---- Health score (0-100) ----
  let score = 0;
  // Setup (25): has accounts + has budget
  if (accountCount >= 1) score += 13;
  if (currentBudget) score += 12;
  // Budget adherence (25): under/on = 25, over = 0, no budget = 12 (already in setup)
  if (currentBudget) {
    if (totalPlanned > 0) {
      const ratio = totalSpent / totalPlanned;
      score += ratio <= 1 ? 25 : ratio <= 1.1 ? 15 : 0;
    } else score += 25;
  }
  // Balance health (25): positive = 25, zero = 12, negative = 0
  if (totalBalance > 0) score += 25;
  else if (totalBalance === 0) score += 12;
  // Goals (25): has active goals + completed any
  if (activeGoals.length > 0) score += 13;
  if (completedGoals.length > 0 || completedThisYear.length > 0) score += 12;

  score = Math.min(100, score);

  // ---- Label ----
  let healthLabel: HomeInsightsData['healthLabel'] = 'needs_attention';
  if (score >= 80) healthLabel = 'excellent';
  else if (score >= 60) healthLabel = 'good';
  else if (score >= 40) healthLabel = 'fair';

  // ---- Budget streak (consecutive months within budget) ----
  const { data: allBudgets } = await (supabase as any)
    .from('budgets')
    .select('id, start_date, end_date')
    .eq('user_id', userId)
    .order('end_date', { ascending: false })
    .limit(12);
  let streak = 0;
  for (const b of (allBudgets ?? []) as { id: string; start_date: string; end_date: string | null }[]) {
    const { data: bc } = await supabase.from('budget_categories').select('planned_amount, spent_amount').eq('budget_id', b.id);
    const planned = (bc ?? []).reduce((s: number, c: { planned_amount: number }) => s + c.planned_amount, 0);
    const spent = (bc ?? []).reduce((s: number, c: { spent_amount: number }) => s + c.spent_amount, 0);
    if (planned > 0 && spent <= planned) streak++;
    else break;
  }

  // ---- Proactive insights (formatted strings) ----
  const formatAmount = (n: number) => n.toLocaleString(undefined, { maximumFractionDigits: 0 });
  const insights: string[] = [];
  if (currentBudget && totalPlanned > 0) {
    const pct = Math.round((totalSpent / totalPlanned) * 100);
    if (pct <= 50) insights.push(`You're only ${pct}% through your budget — great start!`);
    else if (pct <= 90) insights.push(`On track — ${pct}% of budget used.`);
    else if (overspentCategory) {
      const over = overspentCategory.spent - overspentCategory.planned;
      insights.push(`${overspentCategory.name} is over by ${currency} ${formatAmount(over)}`);
    } else insights.push(`Budget is over by ${pct}% — review categories.`);
  } else if (!currentBudget && accountCount > 0) {
    insights.push('Add a budget to track spending and stay on target.');
  }
  if (activeGoals.length > 0 && completedThisYear.length > 0) {
    insights.push(`You've completed ${completedThisYear.length} goals this year — keep it up!`);
  }
  if (streak >= 2) {
    insights.push(`${streak} months within budget — you're on a streak!`);
  }
  if (totalBalance < 0) {
    insights.push('Balance is negative — log deposits to stay accurate.');
  }
  if (accountCount === 0) {
    insights.push('Add your first account to get started.');
  }

  return {
    healthScore: score,
    healthLabel,
    insights: insights.slice(0, 2),
    budgetStreak: streak,
  };
}
