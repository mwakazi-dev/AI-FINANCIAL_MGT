/**
 * Recurring transactions: subscriptions, rent, etc.
 * Auto-suggestions from past transaction patterns.
 */
import { supabase } from '@/lib/supabase';

export type RecurrenceType = 'weekly' | 'monthly' | 'yearly';

export type RecurringTransaction = {
  id: string;
  user_id: string;
  bank_account_id: string;
  type: 'deposit' | 'withdrawal' | 'transfer';
  amount: number;
  note: string | null;
  reference: string | null;
  recurrence: RecurrenceType;
  day_of_month: number | null;
  day_of_week: number | null;
  next_due_date: string;
  transfer_to_account_id: string | null;
  budget_category_id: string | null;
  is_auto_applied: boolean;
  created_at: string;
  updated_at: string;
};

export type RecurringTxInput = {
  bank_account_id: string;
  type: 'deposit' | 'withdrawal' | 'transfer';
  amount: number;
  note?: string | null;
  reference?: string | null;
  recurrence?: RecurrenceType;
  day_of_month?: number | null;
  day_of_week?: number | null;
  next_due_date: string;
  transfer_to_account_id?: string | null;
  budget_category_id?: string | null;
  is_auto_applied?: boolean;
};

export async function listRecurringTransactions(userId: string): Promise<RecurringTransaction[]> {
  const { data } = await (supabase as any)
    .from('recurring_transactions')
    .select('*')
    .eq('user_id', userId)
    .order('next_due_date', { ascending: true });
  return (data ?? []) as RecurringTransaction[];
}

export async function listRecurringForAccount(
  userId: string,
  bankAccountId: string
): Promise<RecurringTransaction[]> {
  const { data } = await (supabase as any)
    .from('recurring_transactions')
    .select('*')
    .eq('user_id', userId)
    .eq('bank_account_id', bankAccountId)
    .order('next_due_date', { ascending: true });
  return (data ?? []) as RecurringTransaction[];
}

export async function createRecurringTransaction(
  userId: string,
  input: RecurringTxInput
): Promise<RecurringTransaction | null> {
  const { data, error } = await (supabase as any)
    .from('recurring_transactions')
    .insert({
      user_id: userId,
      bank_account_id: input.bank_account_id,
      type: input.type,
      amount: input.amount,
      note: input.note ?? null,
      reference: input.reference ?? null,
      recurrence: input.recurrence ?? 'monthly',
      day_of_month: input.day_of_month ?? null,
      day_of_week: input.day_of_week ?? null,
      next_due_date: input.next_due_date,
      transfer_to_account_id: input.transfer_to_account_id ?? null,
      budget_category_id: input.budget_category_id ?? null,
      is_auto_applied: input.is_auto_applied ?? false,
    })
    .select()
    .single();
  if (error) throw error;
  return data as RecurringTransaction;
}

export async function deleteRecurringTransaction(
  userId: string,
  id: string
): Promise<void> {
  const { error } = await (supabase as any)
    .from('recurring_transactions')
    .delete()
    .eq('id', id)
    .eq('user_id', userId);
  if (error) throw error;
}

/** Advance next_due_date after a tx is applied */
export async function advanceRecurringNextDue(
  userId: string,
  id: string,
  appliedDate: string
): Promise<void> {
  const { data } = await (supabase as any)
    .from('recurring_transactions')
    .select('recurrence, day_of_month, day_of_week')
    .eq('id', id)
    .eq('user_id', userId)
    .single();
  if (!data) return;
  const r = data as { recurrence: string; day_of_month: number | null; day_of_week: number | null };
  const applied = new Date(appliedDate);
  let next: Date;
  if (r.recurrence === 'weekly') {
    next = new Date(applied);
    next.setDate(next.getDate() + 7);
  } else if (r.recurrence === 'monthly') {
    next = new Date(applied.getFullYear(), applied.getMonth() + 1, 1);
    const dom = r.day_of_month ?? applied.getDate();
    next.setDate(Math.min(dom, new Date(next.getFullYear(), next.getMonth() + 1, 0).getDate()));
  } else {
    next = new Date(applied.getFullYear() + 1, applied.getMonth(), applied.getDate());
  }
  await (supabase as any)
    .from('recurring_transactions')
    .update({ next_due_date: next.toISOString().slice(0, 10) })
    .eq('id', id)
    .eq('user_id', userId);
}

/** Detect potential recurring transactions from past account_transactions */
export type RecurringSuggestion = {
  note: string | null;
  reference: string | null;
  type: 'deposit' | 'withdrawal' | 'transfer';
  amount: number;
  count: number;
  lastDate: string;
  recurrence: RecurrenceType;
  dayOfMonth?: number;
};

export async function suggestRecurringFromHistory(
  userId: string,
  bankAccountId: string,
  minOccurrences = 2
): Promise<RecurringSuggestion[]> {
  const { data } = await (supabase as any)
    .from('account_transactions')
    .select('type, amount, note, reference, transaction_date')
    .eq('user_id', userId)
    .eq('bank_account_id', bankAccountId)
    .in('type', ['deposit', 'withdrawal'])
    .order('transaction_date', { ascending: false })
    .limit(200);
  const rows = (data ?? []) as { type: string; amount: number; note: string | null; reference: string | null; transaction_date: string }[];

  // Group by (type, amount, normalized note)
  const key = (r: { type: string; amount: number; note: string | null }) =>
    `${r.type}|${r.amount}|${(r.note ?? '').toLowerCase().trim().slice(0, 50)}`;
  const groups = new Map<string, { type: string; amount: number; note: string | null; ref: string | null; dates: string[] }>();
  for (const r of rows) {
    const k = key(r);
    if (!groups.has(k)) groups.set(k, { type: r.type, amount: r.amount, note: r.note, ref: r.reference, dates: [] });
    groups.get(k)!.dates.push(r.transaction_date);
  }

  const suggestions: RecurringSuggestion[] = [];
  for (const [, g] of groups) {
    if (g.dates.length < minOccurrences) continue;
    const sorted = [...g.dates].sort();
    const last = sorted[sorted.length - 1]!;
    const first = sorted[0]!;
    const daysDiff = (new Date(last).getTime() - new Date(first).getTime()) / (24 * 60 * 60 * 1000);
    const gap = daysDiff / (sorted.length - 1);
    let recurrence: RecurrenceType = 'monthly';
    if (gap <= 10) recurrence = 'weekly';
    else if (gap >= 25 && gap <= 35) recurrence = 'monthly';
    else if (gap >= 350) recurrence = 'yearly';

    const lastDate = new Date(last);
    suggestions.push({
      note: g.note,
      reference: g.ref,
      type: g.type as 'deposit' | 'withdrawal',
      amount: g.amount,
      count: g.dates.length,
      lastDate: last,
      recurrence,
      dayOfMonth: lastDate.getDate(),
    });
  }
  suggestions.sort((a, b) => b.count - a.count);
  return suggestions.slice(0, 8);
}
