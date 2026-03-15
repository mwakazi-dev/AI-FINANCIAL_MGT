/**
 * User preferences: notification settings (stored in user_preferences table).
 */
import { supabase } from '@/lib/supabase';

export interface NotificationPrefs {
  notification_budget_reminders: boolean;
  notification_weekly_summary: boolean;
  notification_goal_reminders: boolean;
}

const DEFAULTS: NotificationPrefs = {
  notification_budget_reminders: true,
  notification_weekly_summary: true,
  notification_goal_reminders: true,
};

export async function getNotificationPrefs(userId: string): Promise<NotificationPrefs> {
  const { data } = await (supabase as any)
    .from('user_preferences')
    .select('*')
    .eq('user_id', userId)
    .single();
  if (!data) return { ...DEFAULTS };
  return {
    notification_budget_reminders: data.notification_budget_reminders ?? DEFAULTS.notification_budget_reminders,
    notification_weekly_summary: data.notification_weekly_summary ?? DEFAULTS.notification_weekly_summary,
    notification_goal_reminders: data.notification_goal_reminders ?? DEFAULTS.notification_goal_reminders,
  };
}

export async function updateNotificationPrefs(
  userId: string,
  prefs: Partial<NotificationPrefs>
): Promise<void> {
  await (supabase as any)
    .from('user_preferences')
    .upsert(
      { user_id: userId, ...prefs, updated_at: new Date().toISOString() },
      { onConflict: 'user_id' }
    );
}
