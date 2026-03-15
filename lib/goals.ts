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
  bank_account_id?: string | null;
  budget_id?: string | null;
  monthly_savings_target?: number | null;
  reminder_enabled?: boolean;
  reminder_days_before?: number;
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
    bank_account_id: input.bank_account_id ?? null,
    budget_id: input.budget_id ?? null,
    monthly_savings_target: input.monthly_savings_target ?? null,
    reminder_enabled: input.reminder_enabled ?? false,
    reminder_days_before: input.reminder_days_before ?? 1,
    status: 'active',
  }).select().single();
  if (error) return { goal: null, error: error.message };
  return { goal: data as Goal, error: null };
}

export type GoalUpdateInput = Partial<Pick<Goal, 'title' | 'description' | 'due_date' | 'category' | 'target_amount' | 'currency'>> & {
  current_amount?: number;
  bank_account_id?: string | null;
  budget_id?: string | null;
  monthly_savings_target?: number | null;
  reminder_enabled?: boolean;
  reminder_days_before?: number;
  last_celebrated_milestone?: number;
};

export async function updateGoal(
  userId: string,
  goalId: string,
  updates: GoalUpdateInput
): Promise<{ goal: Goal | null; error: string | null }> {
  const payload: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (updates.title !== undefined) payload.title = updates.title.trim();
  if (updates.description !== undefined) payload.description = updates.description?.trim() || null;
  if (updates.due_date !== undefined) payload.due_date = updates.due_date || null;
  if (updates.category !== undefined) payload.category = updates.category || null;
  if (updates.target_amount !== undefined) payload.target_amount = updates.target_amount;
  if (updates.currency !== undefined) payload.currency = updates.currency || null;
  if (updates.current_amount !== undefined) payload.current_amount = updates.current_amount;
  if (updates.bank_account_id !== undefined) payload.bank_account_id = updates.bank_account_id ?? null;
  if (updates.budget_id !== undefined) payload.budget_id = updates.budget_id ?? null;
  if (updates.monthly_savings_target !== undefined) payload.monthly_savings_target = updates.monthly_savings_target ?? null;
  if (updates.reminder_enabled !== undefined) payload.reminder_enabled = updates.reminder_enabled;
  if (updates.reminder_days_before !== undefined) payload.reminder_days_before = updates.reminder_days_before;
  if (updates.last_celebrated_milestone !== undefined) payload.last_celebrated_milestone = updates.last_celebrated_milestone;
  const { data, error } = await (supabase as any).from('goals').update(payload).eq('id', goalId).eq('user_id', userId).select().single();
  if (error) return { goal: null, error: error.message };
  return { goal: data as Goal, error: null };
}

export type GoalWithExtras = Goal & {
  current_amount?: number;
  bank_account_id?: string | null;
  budget_id?: string | null;
  monthly_savings_target?: number | null;
  reminder_enabled?: boolean;
  reminder_days_before?: number;
  last_celebrated_milestone?: number;
};

/** Progress % (0–100) for goals with target_amount */
export function goalProgressPct(goal: GoalWithExtras): number | null {
  const target = goal.target_amount;
  const current = (goal as GoalWithExtras).current_amount ?? 0;
  if (target == null || target <= 0) return null;
  return Math.min(100, Math.round((current / target) * 100));
}

/** Days until due_date (negative = overdue) */
export function daysUntilDue(dueDate: string | null): number | null {
  if (!dueDate) return null;
  const due = new Date(dueDate);
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  due.setHours(0, 0, 0, 0);
  return Math.ceil((due.getTime() - now.getTime()) / (24 * 60 * 60 * 1000));
}

/** Months to reach target at monthly_savings_target (if both set) */
export function monthsToGoal(goal: GoalWithExtras): number | null {
  const target = goal.target_amount;
  const current = (goal as GoalWithExtras).current_amount ?? 0;
  const monthly = (goal as GoalWithExtras).monthly_savings_target;
  if (target == null || monthly == null || monthly <= 0) return null;
  const remaining = target - current;
  if (remaining <= 0) return 0;
  return Math.ceil(remaining / monthly);
}

/** Next milestone % not yet celebrated (25, 50, 75, 100) */
export function getNextMilestone(goal: GoalWithExtras): number | null {
  const last = (goal as GoalWithExtras).last_celebrated_milestone ?? 0;
  const pct = goalProgressPct(goal);
  if (pct == null) return null;
  const milestones = [25, 50, 75, 100];
  const next = milestones.find((m) => m > last && pct >= m);
  return next ?? null;
}

/** Add savings to goal progress */
export async function addGoalProgress(
  userId: string,
  goalId: string,
  amount: number
): Promise<{ success: boolean; error: string | null }> {
  const { data: goal } = await (supabase as any).from('goals').select('current_amount').eq('id', goalId).eq('user_id', userId).single();
  if (!goal) return { success: false, error: 'Goal not found' };
  const current = Number((goal as { current_amount: number }).current_amount ?? 0);
  return updateGoal(userId, goalId, { current_amount: current + amount }).then((r) =>
    r.error ? { success: false, error: r.error } : { success: true, error: null }
  );
}

/** Mark milestone as celebrated */
export async function celebrateMilestone(
  userId: string,
  goalId: string,
  milestonePct: number
): Promise<{ success: boolean; error: string | null }> {
  return updateGoal(userId, goalId, { last_celebrated_milestone: milestonePct }).then((r) =>
    r.error ? { success: false, error: r.error } : { success: true, error: null }
  );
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
