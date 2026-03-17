/**
 * Bills / recurring expenses with due dates for reminders.
 */
import { supabase } from '@/lib/supabase';

export type BillRecurrence = 'none' | 'monthly' | 'yearly';

export type Bill = {
  id: string;
  user_id: string;
  name: string;
  amount: number;
  currency: string;
  due_date: string;
  recurrence: BillRecurrence;
  budget_category_id: string | null;
  reminder_days_before: number;
  created_at: string;
  updated_at: string;
};

export async function listBills(userId: string): Promise<Bill[]> {
  const { data } = await (supabase as any)
    .from('bills')
    .select('*')
    .eq('user_id', userId)
    .order('due_date', { ascending: true });
  return (data ?? []) as Bill[];
}

export async function listUpcomingBills(
  userId: string,
  daysAhead = 31,
  includeOverdueDays = 30
): Promise<Bill[]> {
  const today = new Date().toISOString().slice(0, 10);
  const past = new Date();
  past.setDate(past.getDate() - includeOverdueDays);
  const pastStr = past.toISOString().slice(0, 10);
  const future = new Date();
  future.setDate(future.getDate() + daysAhead);
  const futureStr = future.toISOString().slice(0, 10);
  const { data } = await (supabase as any)
    .from('bills')
    .select('*')
    .eq('user_id', userId)
    .gte('due_date', pastStr)
    .lte('due_date', futureStr)
    .order('due_date', { ascending: true });
  return (data ?? []) as Bill[];
}

export async function createBill(
  userId: string,
  input: { name: string; amount: number; currency?: string; due_date: string; recurrence?: BillRecurrence; budget_category_id?: string | null; reminder_days_before?: number }
): Promise<{ bill: Bill | null; error: string | null }> {
  const { data, error } = await (supabase as any)
    .from('bills')
    .insert({
      user_id: userId,
      name: input.name.trim(),
      amount: input.amount,
      currency: input.currency ?? 'USD',
      due_date: input.due_date,
      recurrence: input.recurrence ?? 'monthly',
      budget_category_id: input.budget_category_id ?? null,
      reminder_days_before: input.reminder_days_before ?? 3,
    })
    .select()
    .single();
  if (error) return { bill: null, error: error.message };
  return { bill: data as Bill, error: null };
}

export async function updateBill(
  userId: string,
  billId: string,
  updates: Partial<Pick<Bill, 'name' | 'amount' | 'due_date' | 'recurrence' | 'budget_category_id' | 'reminder_days_before'>>
): Promise<{ bill: Bill | null; error: string | null }> {
  const { data, error } = await (supabase as any)
    .from('bills')
    .update({ ...updates, updated_at: new Date().toISOString() })
    .eq('id', billId)
    .eq('user_id', userId)
    .select()
    .single();
  if (error) return { bill: null, error: error.message };
  return { bill: data as Bill, error: null };
}

export async function deleteBill(userId: string, billId: string): Promise<boolean> {
  const { error } = await (supabase as any)
    .from('bills')
    .delete()
    .eq('id', billId)
    .eq('user_id', userId);
  return !error;
}

/** Format due date for display (e.g. "Mar 20" or "Mar 20 (in 3 days)") */
export function formatBillDueDate(dueDateStr: string): string {
  const d = new Date(dueDateStr);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  d.setHours(0, 0, 0, 0);
  const diffDays = Math.ceil((d.getTime() - today.getTime()) / (24 * 60 * 60 * 1000));
  const short = d.toLocaleDateString('default', { month: 'short', day: 'numeric' });
  if (diffDays === 0) return `${short} (today)`;
  if (diffDays === 1) return `${short} (tomorrow)`;
  if (diffDays > 0 && diffDays <= 7) return `${short} (in ${diffDays} days)`;
  return short;
}
