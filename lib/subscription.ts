/**
 * Freemium: subscription tier and usage limits.
 * Premium = unlimited; Free = limits below.
 */
import { supabase } from '@/lib/supabase';

export const FREE_LIMITS = {
  bank_accounts: 1,
  budgets: 1,
  transactions_per_month: 5,
  ai_messages_per_month: 5,
  dashboard_widgets: 1,
  invest_advice_per_month: 1,
} as const;

export type SubscriptionTier = 'free' | 'premium';

export type SubscriptionInterval = 'monthly' | 'annually' | null;

export interface SubscriptionStatus {
  tier: SubscriptionTier;
  interval: SubscriptionInterval;
  expiresAt: string | null;
}

export interface LimitCheck {
  allowed: boolean;
  current: number;
  limit: number;
  tier: SubscriptionTier;
}

/** Returns effective tier: premium only if tier is premium and not expired */
export async function getSubscriptionStatus(userId: string): Promise<SubscriptionStatus> {
  const { data } = await supabase
    .from('profiles')
    .select('subscription_tier, subscription_expires_at, subscription_interval')
    .eq('id', userId)
    .single();
  const row = data as {
    subscription_tier: string;
    subscription_expires_at: string | null;
    subscription_interval: string | null;
  } | null;
  const tier = row?.subscription_tier?.toLowerCase() === 'premium' ? 'premium' : 'free';
  const expiresAt = row?.subscription_expires_at ?? null;
  const isExpired = expiresAt && new Date(expiresAt) < new Date();
  const rawInterval = (row?.subscription_interval ?? '').toString().toLowerCase();
  const interval: SubscriptionInterval =
    rawInterval === 'monthly' ? 'monthly' : ['annually', 'annual', 'yearly'].includes(rawInterval) ? 'annually' : null;
  return {
    tier: tier === 'premium' && !isExpired ? 'premium' : 'free',
    interval: tier === 'premium' && !isExpired ? interval : null,
    expiresAt: isExpired ? null : expiresAt,
  };
}

/** Start of current month (UTC) for monthly limits */
function startOfThisMonth(): string {
  const d = new Date();
  d.setUTCDate(1);
  d.setUTCHours(0, 0, 0, 0);
  return d.toISOString();
}

export async function checkAccountLimit(userId: string): Promise<LimitCheck> {
  const { tier } = await getSubscriptionStatus(userId);
  if (tier === 'premium') return { allowed: true, current: 0, limit: 0, tier: 'premium' };

  const { count } = await supabase
    .from('bank_accounts')
    .select('*', { count: 'exact', head: true })
    .eq('user_id', userId);
  const current = count ?? 0;
  const limit = FREE_LIMITS.bank_accounts;
  return { allowed: current < limit, current, limit, tier: 'free' };
}

export async function checkBudgetLimit(userId: string): Promise<LimitCheck> {
  const { tier } = await getSubscriptionStatus(userId);
  if (tier === 'premium') return { allowed: true, current: 0, limit: 0, tier: 'premium' };

  const { count } = await supabase
    .from('budgets')
    .select('*', { count: 'exact', head: true })
    .eq('user_id', userId);
  const current = count ?? 0;
  const limit = FREE_LIMITS.budgets;
  return { allowed: current < limit, current, limit, tier: 'free' };
}

export async function checkTransactionLimit(userId: string): Promise<LimitCheck> {
  const { tier } = await getSubscriptionStatus(userId);
  if (tier === 'premium') return { allowed: true, current: 0, limit: 0, tier: 'premium' };

  const since = startOfThisMonth();
  const { count } = await (supabase
    .from('account_transactions') as any)
    .select('*', { count: 'exact', head: true })
    .eq('user_id', userId)
    .gte('created_at', since);
  const current = count ?? 0;
  const limit = FREE_LIMITS.transactions_per_month;
  return { allowed: current < limit, current, limit, tier: 'free' };
}

/** Count AI messages: chat_messages in sessions owned by user, last 30 days */
export async function checkAiMessageLimit(userId: string): Promise<LimitCheck> {
  const { tier } = await getSubscriptionStatus(userId);
  if (tier === 'premium') return { allowed: true, current: 0, limit: 0, tier: 'premium' };

  const since = new Date();
  since.setDate(since.getDate() - 30);
  const sinceStr = since.toISOString();

  const { data: sessions } = await supabase
    .from('chat_sessions')
    .select('id')
    .eq('user_id', userId)
    .gte('created_at', sinceStr);
  const sessionIds = (sessions ?? []).map((s: { id: string }) => s.id);
  if (sessionIds.length === 0) {
    return { allowed: true, current: 0, limit: FREE_LIMITS.ai_messages_per_month, tier: 'free' };
  }

  const { count } = await supabase
    .from('chat_messages')
    .select('*', { count: 'exact', head: true })
    .in('session_id', sessionIds)
    .eq('role', 'user')
    .gte('created_at', sinceStr);
  const current = count ?? 0;
  const limit = FREE_LIMITS.ai_messages_per_month;
  return { allowed: current < limit, current, limit, tier: 'free' };
}

export async function checkWidgetLimit(userId: string): Promise<LimitCheck> {
  const { tier } = await getSubscriptionStatus(userId);
  if (tier === 'premium') return { allowed: true, current: 0, limit: 0, tier: 'premium' };

  const { count } = await supabase
    .from('dashboard_widgets')
    .select('*', { count: 'exact', head: true })
    .eq('user_id', userId);
  const current = count ?? 0;
  const limit = FREE_LIMITS.dashboard_widgets;
  return { allowed: current < limit, current, limit, tier: 'free' };
}

/** Free tier: 1 invest advice per calendar month (uses last_invest_advice_at on profile) */
export async function checkInvestAdviceLimit(userId: string): Promise<LimitCheck> {
  const { data: profile } = await supabase
    .from('profiles')
    .select('subscription_tier, subscription_expires_at, last_invest_advice_at')
    .eq('id', userId)
    .single();
  const row = profile as {
    subscription_tier: string;
    subscription_expires_at: string | null;
    last_invest_advice_at: string | null;
  } | null;

  const isPremium =
    row?.subscription_tier === 'premium' &&
    (!row.subscription_expires_at || new Date(row.subscription_expires_at) > new Date());
  if (isPremium) return { allowed: true, current: 0, limit: 0, tier: 'premium' };

  const lastAt = row?.last_invest_advice_at ?? null;
  const startMonth = startOfThisMonth();
  const usedThisMonth = lastAt && new Date(lastAt).toISOString() >= startMonth;
  const current = usedThisMonth ? 1 : 0;
  const limit = FREE_LIMITS.invest_advice_per_month;
  return { allowed: !usedThisMonth, current, limit, tier: 'free' };
}

/** Call after user uses "Get AI advice" to record usage (free tier) */
export async function recordInvestAdviceUsage(userId: string): Promise<void> {
  await (supabase.from('profiles') as any)
    .update({ last_invest_advice_at: new Date().toISOString() })
    .eq('id', userId);
}
