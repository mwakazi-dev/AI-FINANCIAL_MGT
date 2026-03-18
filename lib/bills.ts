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
  last_paid_at: string | null;
  last_paid_budget_id: string | null;
  last_paid_category_id: string | null;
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

/** List bills within an explicit date range (inclusive). */
export async function listBillsInRange(
  userId: string,
  startDate: string,
  endDate: string
): Promise<Bill[]> {
  const { data } = await (supabase as any)
    .from('bills')
    .select('*')
    .eq('user_id', userId)
    .gte('due_date', startDate)
    .lte('due_date', endDate)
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

export type MarkBillPaidOptions = {
  budgetId?: string;
  budgetStartDate?: string;
  budgetEndDate?: string;
};

/** Mark a bill as paid: set last_paid_at, add to budget category spent. Tied to budget period; does NOT advance due_date. */
export async function markBillAsPaid(
  userId: string,
  billId: string,
  options?: MarkBillPaidOptions
): Promise<{ ok: boolean; error?: string }> {
  const { data: bill, error: fetchErr } = await (supabase as any)
    .from('bills')
    .select('*')
    .eq('id', billId)
    .eq('user_id', userId)
    .single();
  if (fetchErr || !bill) return { ok: false, error: 'Bill not found' };

  const now = new Date();
  const nowStr = now.toISOString();
  const budgetId = options?.budgetId;

  if (budgetId && bill.last_paid_budget_id === budgetId) {
    return { ok: true };
  }

  if (budgetId) {
    let categoryId: string | null = null;
    if (bill.budget_category_id) {
      const { data: cat } = await supabase.from('budget_categories').select('id, budget_id').eq('id', bill.budget_category_id).single();
      if (cat && (cat as { budget_id: string }).budget_id === budgetId) categoryId = bill.budget_category_id;
    }
    if (!categoryId) {
      const { data: firstCat } = await supabase.from('budget_categories').select('id').eq('budget_id', budgetId).order('created_at', { ascending: true }).limit(1).maybeSingle();
      categoryId = (firstCat as { id: string } | null)?.id ?? null;
    }
    if (categoryId) {
      const { data: cat } = await supabase.from('budget_categories').select('spent_amount').eq('id', categoryId).single();
      const currentSpent = (cat as { spent_amount: number } | null)?.spent_amount ?? 0;
      const { error: catErr } = await (supabase.from('budget_categories') as any).update({ spent_amount: currentSpent + Number(bill.amount) }).eq('id', categoryId);
      if (catErr) return { ok: false, error: catErr.message };
    }
    const { error: updateErr } = await (supabase as any)
      .from('bills')
      .update({
        last_paid_at: nowStr,
        last_paid_budget_id: budgetId ?? null,
        last_paid_category_id: categoryId ?? null,
        updated_at: nowStr,
      })
      .eq('id', billId)
      .eq('user_id', userId);
    if (updateErr) return { ok: false, error: updateErr.message };
  } else if (bill.budget_category_id) {
    const { data: cat } = await supabase.from('budget_categories').select('spent_amount').eq('id', bill.budget_category_id).single();
    const currentSpent = (cat as { spent_amount: number } | null)?.spent_amount ?? 0;
    const { error: catErr } = await (supabase.from('budget_categories') as any).update({ spent_amount: currentSpent + Number(bill.amount) }).eq('id', bill.budget_category_id);
    if (catErr) return { ok: false, error: catErr.message };
    const { error: updateErr } = await (supabase as any)
      .from('bills')
      .update({ last_paid_at: nowStr, last_paid_category_id: bill.budget_category_id, updated_at: nowStr })
      .eq('id', billId)
      .eq('user_id', userId);
    if (updateErr) return { ok: false, error: updateErr.message };
  }

  return { ok: true };
}

/** Revert a bill from paid to not paid for the given budget period. Subtracts from category spent. */
export async function revertBillPaid(
  userId: string,
  billId: string,
  options?: MarkBillPaidOptions
): Promise<{ ok: boolean; error?: string }> {
  const { data: bill, error: fetchErr } = await (supabase as any)
    .from('bills')
    .select('*')
    .eq('id', billId)
    .eq('user_id', userId)
    .single();
  if (fetchErr || !bill) return { ok: false, error: 'Bill not found' };

  const budgetId = options?.budgetId;
  if (!budgetId || bill.last_paid_budget_id !== budgetId) {
    return { ok: false, error: 'Bill is not marked as paid for this budget period' };
  }

  let categoryId: string | null = bill.last_paid_category_id ?? null;
  if (!categoryId) {
    if (bill.budget_category_id) {
      const { data: cat } = await supabase.from('budget_categories').select('id, budget_id').eq('id', bill.budget_category_id).single();
      if (cat && (cat as { budget_id: string }).budget_id === budgetId) categoryId = bill.budget_category_id;
    }
    if (!categoryId) {
      const { data: firstCat } = await supabase.from('budget_categories').select('id').eq('budget_id', budgetId).order('created_at', { ascending: true }).limit(1).maybeSingle();
      categoryId = (firstCat as { id: string } | null)?.id ?? null;
    }
  }
  if (categoryId) {
    const { data: cat } = await supabase.from('budget_categories').select('spent_amount').eq('id', categoryId).single();
    const currentSpent = (cat as { spent_amount: number } | null)?.spent_amount ?? 0;
    const newSpent = Math.max(0, currentSpent - Number(bill.amount));
    const { error: catErr } = await (supabase.from('budget_categories') as any).update({ spent_amount: newSpent }).eq('id', categoryId);
    if (catErr) return { ok: false, error: catErr.message };
  }

  const nowStr = new Date().toISOString();
  const { error: updateErr } = await (supabase as any)
    .from('bills')
    .update({ last_paid_at: null, last_paid_budget_id: null, last_paid_category_id: null, updated_at: nowStr })
    .eq('id', billId)
    .eq('user_id', userId);
  if (updateErr) return { ok: false, error: updateErr.message };

  return { ok: true };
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
