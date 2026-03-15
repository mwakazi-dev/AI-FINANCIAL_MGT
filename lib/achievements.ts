/**
 * Achievement badges: streak and milestone tracking.
 */
import { supabase } from '@/lib/supabase';
import { getHomeInsights } from '@/lib/homeInsights';

export const ACHIEVEMENTS = [
  { id: 'streak_7', emoji: '🔥', nameKey: 'achievement_streak_7', descKey: 'achievement_streak_7_desc', minStreak: 7 },
  { id: 'streak_30', emoji: '🌟', nameKey: 'achievement_streak_30', descKey: 'achievement_streak_30_desc', minStreak: 30 },
  { id: 'streak_90', emoji: '👑', nameKey: 'achievement_streak_90', descKey: 'achievement_streak_90_desc', minStreak: 90 },
  { id: 'first_budget', emoji: '📊', nameKey: 'achievement_first_budget', descKey: 'achievement_first_budget_desc' },
  { id: 'first_goal', emoji: '🎯', nameKey: 'achievement_first_goal', descKey: 'achievement_first_goal_desc' },
  { id: 'saver', emoji: '💰', nameKey: 'achievement_saver', descKey: 'achievement_saver_desc' },
] as const;

export type AchievementId = typeof ACHIEVEMENTS[number]['id'];

export interface UserAchievement {
  id: string;
  user_id: string;
  badge_id: string;
  unlocked_at: string;
}

export async function syncAndGetAchievements(userId: string): Promise<{
  unlocked: UserAchievement[];
  streak: number;
  badges: { id: string; nameKey: string; descKey: string; emoji: string; unlocked: boolean; unlockedAt?: string }[];
}> {
  const currency = 'USD';
  const insights = await getHomeInsights(userId, currency);

  const { data: existing } = await (supabase as any)
    .from('user_achievements')
    .select('badge_id, unlocked_at')
    .eq('user_id', userId);
  const unlockedSet = new Set((existing ?? []).map((r: { badge_id: string }) => r.badge_id));
  const unlockedAtMap = Object.fromEntries((existing ?? []).map((r: { badge_id: string; unlocked_at: string }) => [r.badge_id, r.unlocked_at]));

  const toUnlock: string[] = [];

  if (insights.budgetStreak >= 7 && !unlockedSet.has('streak_7')) toUnlock.push('streak_7');
  if (insights.budgetStreak >= 30 && !unlockedSet.has('streak_30')) toUnlock.push('streak_30');
  if (insights.budgetStreak >= 90 && !unlockedSet.has('streak_90')) toUnlock.push('streak_90');

  if (toUnlock.length > 0) {
    await (supabase as any)
      .from('user_achievements')
      .upsert(toUnlock.map((badge_id) => ({ user_id: userId, badge_id })), {
        onConflict: 'user_id,badge_id',
      });
  }

  const { data: allUnlocked } = await (supabase as any)
    .from('user_achievements')
    .select('*')
    .eq('user_id', userId)
    .order('unlocked_at', { ascending: false });

  const { count: budgetCount } = await (supabase as any).from('budgets').select('*', { count: 'exact', head: true }).eq('user_id', userId);
  const { count: goalCount } = await (supabase as any).from('goals').select('*', { count: 'exact', head: true }).eq('user_id', userId);
  const { count: accCount } = await (supabase as any).from('bank_accounts').select('*', { count: 'exact', head: true }).eq('user_id', userId);

  if ((budgetCount ?? 0) >= 1 && !unlockedSet.has('first_budget')) {
    await (supabase as any).from('user_achievements').upsert([{ user_id: userId, badge_id: 'first_budget' }], { onConflict: 'user_id,badge_id' });
  }
  if ((goalCount as number) >= 1 && !unlockedSet.has('first_goal')) {
    await (supabase as any).from('user_achievements').upsert([{ user_id: userId, badge_id: 'first_goal' }], { onConflict: 'user_id,badge_id' });
  }
  if ((accCount as number) >= 1 && !unlockedSet.has('saver')) {
    await (supabase as any).from('user_achievements').upsert([{ user_id: userId, badge_id: 'saver' }], { onConflict: 'user_id,badge_id' });
  }

  const { data: finalUnlocked } = await (supabase as any)
    .from('user_achievements')
    .select('*')
    .eq('user_id', userId)
    .order('unlocked_at', { ascending: false });

  const uMap = Object.fromEntries((finalUnlocked ?? []).map((u: UserAchievement) => [u.badge_id, u]));

  const badges = ACHIEVEMENTS.map((a) => ({
    id: a.id,
    nameKey: a.nameKey,
    descKey: a.descKey,
    emoji: a.emoji,
    unlocked: !!uMap[a.id],
    unlockedAt: uMap[a.id]?.unlocked_at,
  }));

  return {
    unlocked: (finalUnlocked ?? []) as UserAchievement[],
    streak: insights.budgetStreak,
    badges,
  };
}
