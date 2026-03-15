/**
 * Builds a "Today you..." summary for chat and Akili context.
 */
import { supabase } from '@/lib/supabase';

export async function buildTodaySummary(userId: string): Promise<string> {
  const today = new Date().toISOString().slice(0, 10);

  const [txRes, goalsRes] = await Promise.all([
    (supabase as any)
      .from('account_transactions')
      .select('amount, type, note, transaction_date, bank_account_id')
      .eq('user_id', userId)
      .gte('transaction_date', today)
      .lte('transaction_date', today)
      .order('created_at', { ascending: false }),
    (supabase as any)
      .from('goals')
      .select('id, title, current_amount, target_amount, last_celebrated_milestone, updated_at')
      .eq('user_id', userId)
      .eq('status', 'active')
      .not('target_amount', 'is', null),
  ]);

  const txs = (txRes?.data ?? []) as { amount: number; type: string; note: string | null }[];
  const goals = (goalsRes?.data ?? []) as { title: string; current_amount: number; updated_at: string }[];

  const parts: string[] = [];

  if (txs.length > 0) {
    const withdrawals = txs.filter((t) => t.type === 'withdrawal');
    const deposits = txs.filter((t) => t.type === 'deposit');
    const transfers = txs.filter((t) => t.type === 'transfer');
    if (withdrawals.length > 0) {
      const total = withdrawals.reduce((s, t) => s + t.amount, 0);
      parts.push(`recorded ${withdrawals.length} withdrawal(s) totaling ${total.toLocaleString()}`);
    }
    if (deposits.length > 0) {
      const total = deposits.reduce((s, t) => s + t.amount, 0);
      parts.push(`recorded ${deposits.length} deposit(s) totaling ${total.toLocaleString()}`);
    }
    if (transfers.length > 0) {
      parts.push(`made ${transfers.length} transfer(s)`);
    }
  }

  const todayStart = new Date(today);
  todayStart.setHours(0, 0, 0, 0);
  const goalsUpdatedToday = goals.filter((g) => new Date(g.updated_at) >= todayStart && (g.current_amount ?? 0) > 0);
  if (goalsUpdatedToday.length > 0) {
    parts.push(`updated progress on ${goalsUpdatedToday.length} goal(s)`);
  }

  if (parts.length === 0) return '';
  return `Today you: ${parts.join('; ')}.`;
}
