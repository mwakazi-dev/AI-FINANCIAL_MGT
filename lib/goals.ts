/**
 * Goals: yearly, quarterly, monthly, weekly, daily. CRUD and period helpers for UI and Akili.
 */
import { supabase } from '@/lib/supabase';
import type { Goal } from '@/types/database';

export type GoalPeriodType = 'yearly' | 'quarterly' | 'monthly' | 'weekly' | 'daily';
export type GoalCategory = 'financial' | 'health' | 'personal' | 'career' | 'learning' | 'other';
export type GoalStatus = 'active' | 'completed' | 'cancelled';

const CURRENT_YEAR = new Date().getFullYear();

/** Current quarter (1–4) */
function getCurrentQuarter(): number {
  return Math.ceil((new Date().getMonth() + 1) / 3);
}

/** ISO week number (1–53) */
function getISOWeek(d: Date): number {
  const start = new Date(d.getFullYear(), 0, 1);
  const days = Math.floor((d.getTime() - start.getTime()) / (24 * 60 * 60 * 1000));
  return Math.ceil((days + start.getDay() + 1) / 7);
}

/** period_value for yearly: "2025" */
export function periodValueYearly(year?: number): string {
  return String(year ?? CURRENT_YEAR);
}

/** period_value for quarterly: "2025-Q2" */
export function periodValueQuarterly(year?: number, quarter?: number): string {
  const y = year ?? CURRENT_YEAR;
  const q = quarter ?? getCurrentQuarter();
  return `${y}-Q${q}`;
}

/** period_value for monthly: "2025-03" */
export function periodValueMonthly(year?: number, month?: number): string {
  const d = new Date();
  const y = year ?? d.getFullYear();
  const m = month ?? d.getMonth() + 1;
  return `${y}-${String(m).padStart(2, '0')}`;
}

/** period_value for weekly: "2025-W22" */
export function periodValueWeekly(year?: number, week?: number): string {
  const d = new Date();
  const y = year ?? d.getFullYear();
  const w = week ?? getISOWeek(d);
  return `${y}-W${String(w).padStart(2, '0')}`;
}

/** period_value for daily: "2025-03-09" (ISO date) */
export function periodValueDaily(date?: Date): string {
  const d = date ?? new Date();
  return d.toISOString().slice(0, 10);
}

/** Human label for period_value */
export function periodLabel(periodType: GoalPeriodType, periodValue: string): string {
  if (periodType === 'yearly') return periodValue;
  if (periodType === 'quarterly') {
    const [y, q] = periodValue.split('-Q');
    return `${y} Q${q}`;
  }
  if (periodType === 'monthly') {
    const [y, m] = periodValue.split('-');
    const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
    const monthName = months[parseInt(m || '1', 10) - 1] ?? m;
    return `${monthName} ${y}`;
  }
  if (periodType === 'weekly') {
    const [y, w] = periodValue.split('-W');
    return `${y} Week ${w}`;
  }
  if (periodType === 'daily') return periodValue;
  return periodValue;
}

/** List goals for user, optionally by period type and status */
export async function listGoals(
  userId: string,
  options?: { periodType?: GoalPeriodType; status?: GoalStatus; periodValue?: string }
): Promise<Goal[]> {
  let q = (supabase as any).from('goals').select('*').eq('user_id', userId).order('period_value', { ascending: false }).order('created_at', { ascending: false });
  if (options?.periodType) q = q.eq('period_type', options.periodType);
  if (options?.status) q = q.eq('status', options.status);
  if (options?.periodValue) q = q.eq('period_value', options.periodValue);
  const { data } = await q;
  return (data ?? []) as Goal[];
}

export interface CreateGoalInput {
  title: string;
  description?: string | null;
  period_type: GoalPeriodType;
  period_value: string;
  due_date?: string | null;
  category?: GoalCategory | null;
  target_amount?: number | null;
  currency?: string | null;
}

export async function createGoal(userId: string, input: CreateGoalInput): Promise<{ goal: Goal | null; error: string | null }> {
  const { data, error } = await (supabase as any).from('goals').insert({
    user_id: userId,
    title: input.title.trim(),
    description: input.description?.trim() || null,
    period_type: input.period_type,
    period_value: input.period_value.trim(),
    due_date: input.due_date || null,
    category: input.category || null,
    target_amount: input.target_amount ?? null,
    currency: input.currency || null,
    status: 'active',
  }).select().single();
  if (error) return { goal: null, error: error.message };
  return { goal: data as Goal, error: null };
}

export async function updateGoal(
  userId: string,
  goalId: string,
  updates: Partial<Pick<Goal, 'title' | 'description' | 'due_date' | 'category' | 'target_amount' | 'currency'>>
): Promise<{ goal: Goal | null; error: string | null }> {
  const payload: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (updates.title !== undefined) payload.title = updates.title.trim();
  if (updates.description !== undefined) payload.description = updates.description?.trim() || null;
  if (updates.due_date !== undefined) payload.due_date = updates.due_date || null;
  if (updates.category !== undefined) payload.category = updates.category || null;
  if (updates.target_amount !== undefined) payload.target_amount = updates.target_amount;
  if (updates.currency !== undefined) payload.currency = updates.currency || null;
  const { data, error } = await (supabase as any).from('goals').update(payload).eq('id', goalId).eq('user_id', userId).select().single();
  if (error) return { goal: null, error: error.message };
  return { goal: data as Goal, error: null };
}

export async function completeGoal(userId: string, goalId: string): Promise<{ success: boolean; error: string | null }> {
  const { error } = await (supabase as any).from('goals').update({
    status: 'completed',
    completed_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  }).eq('id', goalId).eq('user_id', userId);
  return { success: !error, error: error?.message ?? null };
}

/** Return a completed goal to active status */
export async function reactivateGoal(userId: string, goalId: string): Promise<{ success: boolean; error: string | null }> {
  const { error } = await (supabase as any).from('goals').update({
    status: 'active',
    completed_at: null,
    updated_at: new Date().toISOString(),
  }).eq('id', goalId).eq('user_id', userId);
  return { success: !error, error: error?.message ?? null };
}

export async function cancelGoal(userId: string, goalId: string): Promise<{ success: boolean; error: string | null }> {
  const { error } = await (supabase as any).from('goals').update({
    status: 'cancelled',
    updated_at: new Date().toISOString(),
  }).eq('id', goalId).eq('user_id', userId);
  return { success: !error, error: error?.message ?? null };
}

export async function deleteGoal(userId: string, goalId: string): Promise<{ success: boolean; error: string | null }> {
  const { error } = await (supabase as any).from('goals').delete().eq('id', goalId).eq('user_id', userId);
  return { success: !error, error: error?.message ?? null };
}

export async function getGoalByIdOrTitle(userId: string, goalId?: string, title?: string): Promise<Goal | null> {
  if (goalId) {
    const { data } = await (supabase as any).from('goals').select('*').eq('id', goalId).eq('user_id', userId).single();
    return data as Goal | null;
  }
  if (title?.trim()) {
    const { data } = await (supabase as any).from('goals').select('*').eq('user_id', userId).ilike('title', title.trim()).limit(1).maybeSingle();
    return data as Goal | null;
  }
  return null;
}
