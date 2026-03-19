/**
 * Akili CRUD tools: execute create/read/update/delete on app modules from chat.
 * Actions are triggered when the AI includes AKILI_ACTION:{"action":"...","params":{...}} in its reply.
 */
import { supabase } from '@/lib/supabase';
import {
  checkAccountLimit,
  checkTransactionLimit,
  checkBudgetLimit,
  checkWidgetLimit,
} from '@/lib/subscription';
import { addAccountTransaction, type TransactionType } from '@/lib/accountTransactions';
import { createWidget, deleteWidget, listWidgets, type WidgetKind } from '@/lib/dashboard';
import { saveBudgetToSupabase } from '@/lib/budgetAgent';
import type { AIBudget } from '@/lib/budgetAgent';
import {
  createGoal,
  updateGoal,
  completeGoal,
  deleteGoal,
  addGoalProgress,
  getGoalByIdOrTitle,
  periodValueYearly,
  periodValueQuarterly,
  periodValueMonthly,
  periodValueWeekly,
  periodValueDaily,
  type GoalPeriodType,
  type GoalCategory,
} from '@/lib/goals';
import { createBill, deleteBill, listBills, markBillAsPaid, revertBillPaid, type BillRecurrence } from '@/lib/bills';
import { getShareLink } from '@/lib/budgetShare';
import { addHolding, deleteHolding, listHoldings } from '@/lib/invest';

export type AkiliAction =
  | 'create_account'
  | 'update_account'
  | 'delete_account'
  | 'delete_all_accounts'
  | 'add_transaction'
  | 'delete_transaction'
  | 'create_budget'
  | 'link_budget'
  | 'delete_budget'
  | 'add_widget'
  | 'delete_widget'
  | 'update_profile'
  | 'create_goal'
  | 'update_goal'
  | 'add_goal_progress'
  | 'complete_goal'
  | 'delete_goal'
  | 'add_bill'
  | 'mark_bill_paid'
  | 'revert_bill_paid'
  | 'delete_bill'
  | 'add_budget_category'
  | 'share_budget'
  | 'add_holding'
  | 'delete_holding';

export type AkiliParams = {
  create_account?: { name: string; account_type?: string; balance?: number; currency?: string; color?: string };
  update_account?: { account_id?: string; account_name?: string; name?: string; balance?: number; currency?: string; color?: string };
  delete_account?: { account_id?: string; account_name?: string };
  delete_all_accounts?: Record<string, never>;
  add_transaction?: {
    account_name?: string;
    account_id?: string;
    type: TransactionType;
    amount: number;
    note?: string;
    transfer_to_account_name?: string;
    date?: string;
  };
  delete_transaction?: { transaction_id?: string; account_name?: string; amount?: number; date?: string };
  create_budget?: {
    name: string;
    period?: 'monthly' | 'weekly';
    total_amount: number;
    categories?: { name: string; planned_amount: number }[];
  };
  link_budget?: { budget_id?: string; budget_name?: string; account_id?: string; account_name?: string; unlink?: boolean };
  delete_budget?: { budget_id?: string; budget_name?: string };
  add_widget?: { kind: WidgetKind; config?: Record<string, unknown> };
  delete_widget?: { widget_id?: string; kind?: string };
  update_profile?: { monthly_income?: number; currency?: string; risk_tolerance?: 'conservative' | 'moderate' | 'aggressive'; country?: string };
  create_goal?: {
    title: string;
    description?: string;
    period_type: GoalPeriodType;
    period_value?: string;
    category?: GoalCategory;
    target_amount?: number;
    currency?: string;
    due_date?: string;
    account_name?: string;
    budget_name?: string;
    monthly_savings_target?: number;
    reminder_enabled?: boolean;
    reminder_days_before?: number;
  };
  update_goal?: {
    goal_id?: string;
    goal_title?: string;
    title?: string;
    description?: string;
    target_amount?: number;
    currency?: string;
    due_date?: string;
    account_name?: string;
    budget_name?: string;
    monthly_savings_target?: number;
    reminder_enabled?: boolean;
    reminder_days_before?: number;
  };
  add_goal_progress?: { goal_id?: string; goal_title?: string; amount: number };
  complete_goal?: { goal_id?: string; goal_title?: string };
  delete_goal?: { goal_id?: string; goal_title?: string };
  add_bill?: { name: string; amount: number; due_date: string; recurrence?: BillRecurrence; currency?: string };
  mark_bill_paid?: { bill_id?: string; bill_name?: string };
  revert_bill_paid?: { bill_id?: string; bill_name?: string; budget_id?: string };
  delete_bill?: { bill_id?: string; bill_name?: string };
  add_budget_category?: { budget_name?: string; budget_id?: string; category_name: string; planned_amount: number };
  share_budget?: { budget_name?: string; budget_id?: string };
  add_holding?: { symbol: string; quantity: number; avg_cost: number; asset_type?: string; currency?: string };
  delete_holding?: { holding_id?: string; symbol?: string };
};

export interface AkiliActionResult {
  success: boolean;
  message: string;
  error?: string;
  undo?: { action: AkiliAction; params: Record<string, unknown>; label?: string };
}

async function getAccountByIdOrName(userId: string, id?: string, name?: string): Promise<{ id: string; name: string } | null> {
  if (id) {
    const { data } = await (supabase as any).from('bank_accounts').select('id, name').eq('id', id).eq('user_id', userId).single();
    return data;
  }
  if (name) {
    const { data } = await (supabase as any).from('bank_accounts').select('id, name').eq('user_id', userId).ilike('name', name).limit(1).maybeSingle();
    if (data) return data;
    const { data: list } = await (supabase as any).from('bank_accounts').select('id, name').eq('user_id', userId);
    const match = (list ?? []).find((a: { name: string }) => a.name.toLowerCase().includes(name.toLowerCase()));
    return match ?? null;
  }
  return null;
}

/** RLS returns owned + shared budgets; do not filter by user_id. */
async function getBudgetByIdOrName(_userId: string, id?: string, name?: string): Promise<{ id: string; name: string } | null> {
  if (id) {
    const { data } = await (supabase as any).from('budgets').select('id, name').eq('id', id).single();
    return data;
  }
  if (name) {
    const { data } = await (supabase as any).from('budgets').select('id, name').ilike('name', name).limit(1).maybeSingle();
    return data ?? null;
  }
  return null;
}

/** Get the active budget for today. Prefer current month (start_date desc) over yearly budgets. */
async function getActiveBudgetForToday(userId: string): Promise<{ id: string; start_date: string; end_date: string } | null> {
  const today = new Date().toISOString().slice(0, 10);
  const { data: list } = await (supabase as any)
    .from('budgets')
    .select('id, start_date, end_date')
    .eq('user_id', userId)
    .lte('start_date', today)
    .order('start_date', { ascending: false });
  const budgets = (list ?? []) as { id: string; start_date: string; end_date: string | null }[];
  const active = budgets.find((b) => !b.end_date || b.end_date >= today);
  if (!active) return null;
  return { id: active.id, start_date: active.start_date, end_date: active.end_date ?? active.start_date };
}

export async function executeAkiliAction(
  userId: string,
  action: AkiliAction,
  params: AkiliParams[keyof AkiliParams],
  options: { isPremium: boolean }
): Promise<AkiliActionResult> {
  const { isPremium } = options;

  try {
    switch (action) {
      case 'create_account': {
        const p = params as AkiliParams['create_account'];
        if (!p?.name?.trim()) return { success: false, message: '', error: 'Account name is required' };
        if (!isPremium) {
          const limit = await checkAccountLimit(userId);
          if (!limit.allowed) return { success: false, message: '', error: 'Free plan limit reached. Upgrade to add more accounts.' };
        }
        const type = (p.account_type ?? 'other').toLowerCase();
        const accountType = ['checking', 'savings', 'credit', 'investment', 'other'].includes(type) ? type : 'other';
        const balance = Number(p.balance) || 0;
        const currency = (p.currency ?? 'USD').trim() || 'USD';
        const color = p.color?.trim();
        const validColor = color && /^#[0-9A-Fa-f]{6}$/.test(color) ? color : null;
        const { data: inserted, error } = await (supabase as any).from('bank_accounts').insert({
          user_id: userId,
          name: p.name.trim(),
          account_type: accountType,
          balance,
          currency,
          ...(validColor && { color: validColor }),
        }).select('id').single();
        if (error) return { success: false, message: '', error: error.message };
        const accountId = (inserted as { id: string } | null)?.id;
        if (!accountId) return { success: false, message: '', error: 'Insert failed' };
        return {
          success: true,
          message: `Created account "${p.name.trim()}" with balance ${currency} ${balance.toLocaleString()}.`,
          undo: { action: 'delete_account', params: { account_id: accountId }, label: `Undo create account` },
        };
      }

      case 'update_account': {
        const p = params as AkiliParams['update_account'];
        const acc = await getAccountByIdOrName(userId, p?.account_id, p?.account_name);
        if (!acc) return { success: false, message: '', error: 'Account not found' };
        const updates: Record<string, unknown> = {};
        if (p?.name?.trim()) updates.name = p.name.trim();
        if (typeof p?.balance === 'number') updates.balance = p.balance;
        if (p?.currency?.trim()) updates.currency = p.currency.trim();
        const color = p?.color?.trim();
        if (color && /^#[0-9A-Fa-f]{6}$/.test(color)) updates.color = color;
        if (Object.keys(updates).length === 0) return { success: false, message: '', error: 'Nothing to update' };
        const { error } = await (supabase as any).from('bank_accounts').update(updates).eq('id', acc.id).eq('user_id', userId);
        if (error) return { success: false, message: '', error: error.message };
        return { success: true, message: `Updated account "${acc.name}".` };
      }

      case 'delete_account': {
        const p = params as AkiliParams['delete_account'];
        const acc = await getAccountByIdOrName(userId, p?.account_id, p?.account_name);
        if (!acc) return { success: false, message: '', error: 'Account not found' };
        const { error } = await (supabase as any).from('bank_accounts').delete().eq('id', acc.id).eq('user_id', userId);
        if (error) return { success: false, message: '', error: error.message };
        return { success: true, message: `Deleted account "${acc.name}".` };
      }

      case 'delete_all_accounts': {
        const { data: accounts } = await (supabase as any).from('bank_accounts').select('id, name').eq('user_id', userId);
        const list = (accounts ?? []) as { id: string; name: string }[];
        if (list.length === 0) return { success: true, message: 'No accounts to delete.' };
        for (const acc of list) {
          await (supabase as any).from('bank_accounts').delete().eq('id', acc.id).eq('user_id', userId);
        }
        return { success: true, message: `Deleted ${list.length} account(s): ${list.map((a) => a.name).join(', ')}.` };
      }

      case 'add_transaction': {
        const p = params as AkiliParams['add_transaction'];
        if (!p?.type || typeof p?.amount !== 'number' || p.amount <= 0)
          return { success: false, message: '', error: 'Valid type and amount required' };
        if (!isPremium) {
          const limit = await checkTransactionLimit(userId);
          if (!limit.allowed) return { success: false, message: '', error: 'Free plan transaction limit reached this month.' };
        }
        const acc = await getAccountByIdOrName(userId, p.account_id, p.account_name);
        if (!acc) return { success: false, message: '', error: 'Account not found' };
        let transferToId: string | null = null;
        if (p.type === 'transfer' && (p.transfer_to_account_name || p.transfer_to_account_name === '')) {
          const toAcc = await getAccountByIdOrName(userId, undefined, p.transfer_to_account_name);
          if (!toAcc || toAcc.id === acc.id) return { success: false, message: '', error: 'Transfer target account not found or same account' };
          transferToId = toAcc.id;
        }
        const result = await addAccountTransaction(userId, {
          bank_account_id: acc.id,
          type: p.type as TransactionType,
          amount: p.amount,
          note: p.note ?? null,
          transaction_date: p.date ?? new Date().toISOString().slice(0, 10),
          transfer_to_account_id: transferToId,
        });
        if (!result.success) return { success: false, message: '', error: result.error };
        const typeLabel = p.type === 'deposit' ? 'Deposit' : p.type === 'withdrawal' ? 'Withdrawal' : 'Transfer';
        const transactionId = result.id;
        return {
          success: true,
          message: `${typeLabel} of ${p.amount.toLocaleString()} recorded for "${acc.name}".`,
          undo: transactionId
            ? { action: 'delete_transaction', params: { transaction_id: transactionId }, label: 'Undo add transaction' }
            : undefined,
        };
      }

      case 'delete_transaction': {
        const p = params as AkiliParams['delete_transaction'];
        if (p?.transaction_id) {
          const { deleteAccountTransaction } = await import('@/lib/accountTransactions');
          const result = await deleteAccountTransaction(userId, p.transaction_id);
          if (!result.success) return { success: false, message: '', error: result.error };
          return { success: true, message: 'Transaction deleted.' };
        }
        return { success: false, message: '', error: 'Transaction ID required to delete. Ask user to confirm which transaction.' };
      }

      case 'create_budget': {
        const p = params as AkiliParams['create_budget'];
        if (!p?.name?.trim() || typeof p?.total_amount !== 'number')
          return { success: false, message: '', error: 'Budget name and total_amount required' };
        if (!isPremium) {
          const limit = await checkBudgetLimit(userId);
          if (!limit.allowed) return { success: false, message: '', error: 'Free plan allows one budget. Upgrade for more.' };
        }
        const period = p.period === 'weekly' ? 'weekly' : 'monthly';
        const today = new Date();
        const startDate = today.toISOString().slice(0, 10);
        const endDate = period === 'monthly'
          ? new Date(today.getFullYear(), today.getMonth() + 1, 0).toISOString().slice(0, 10)
          : new Date(today.getTime() + 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
        const categories = Array.isArray(p.categories) && p.categories.length > 0
          ? p.categories.map((c) => ({ name: c.name, planned_amount: Number(c.planned_amount) || 0, icon: '' }))
          : [
              { name: 'General', planned_amount: p.total_amount, icon: '💰' },
            ];
        const budget: AIBudget = {
          name: p.name.trim(),
          period: period,
          total_amount: p.total_amount,
          start_date: startDate,
          end_date: endDate,
          categories,
        };
        const result = await saveBudgetToSupabase(userId, budget);
        if (!result.success) return { success: false, message: '', error: result.error };
        return { success: true, message: `Budget "${p.name.trim()}" created with ${categories.length} categories.` };
      }

      case 'link_budget': {
        const p = params as AkiliParams['link_budget'];
        let budget = await getBudgetByIdOrName(userId, p?.budget_id, p?.budget_name);
        if (!budget) {
          const active = await getActiveBudgetForToday(userId);
          if (active) {
            const { data } = await (supabase as any).from('budgets').select('id, name').eq('id', active.id).single();
            budget = data;
          }
        }
        if (!budget) return { success: false, message: '', error: 'Budget not found. Specify a budget name or create one first.' };
        const { data: currentBudgetRow } = await (supabase as any)
          .from('budgets')
          .select('bank_account_id')
          .eq('id', budget.id)
          .maybeSingle();
        const prevAccountId = (currentBudgetRow as any)?.bank_account_id ?? null;
        let account: { id: string; name: string } | null = null;
        let accountId: string | null = null;
        if (!p?.unlink && (p?.account_id || p?.account_name)) {
          account = await getAccountByIdOrName(userId, p.account_id, p.account_name);
          if (!account) return { success: false, message: '', error: 'Account not found' };
          accountId = account.id;
        }
        const { data: updated, error } = await (supabase as any)
          .from('budgets')
          .update({ bank_account_id: accountId })
          .eq('id', budget.id)
          .select('id, bank_account_id')
          .maybeSingle();
        if (error) return { success: false, message: '', error: error.message };
        if (!updated) return { success: false, message: '', error: 'Budget could not be updated (no access or not found)' };
        const undo = prevAccountId
          ? { action: 'link_budget' as AkiliAction, params: { budget_id: budget.id, account_id: prevAccountId }, label: 'Undo link budget' }
          : { action: 'link_budget' as AkiliAction, params: { budget_id: budget.id, unlink: true }, label: 'Undo link budget' };
        return {
          success: true,
          message: accountId
            ? `Budget "${budget.name}" linked to account "${account?.name ?? p.account_name ?? ''}".`
            : `Budget "${budget.name}" unlinked from account.`,
          undo,
        };
      }

      case 'delete_budget': {
        const p = params as AkiliParams['delete_budget'];
        const budget = await getBudgetByIdOrName(userId, p?.budget_id, p?.budget_name);
        if (!budget) return { success: false, message: '', error: 'Budget not found' };
        await (supabase as any).from('budget_categories').delete().eq('budget_id', budget.id);
        const { error } = await (supabase as any).from('budgets').delete().eq('id', budget.id);
        if (error) return { success: false, message: '', error: error.message };
        return { success: true, message: `Budget "${budget.name}" deleted.` };
      }

      case 'add_widget': {
        const p = params as AkiliParams['add_widget'];
        const kind = p?.kind ?? 'recent_transactions';
        const limit = await checkWidgetLimit(userId);
        // Premium from context, or fetch profile directly (avoids DB/RLS/timing issues)
        let allowed = limit.allowed || isPremium;
        if (!allowed) {
          const { data: prof } = await (supabase as any).from('profiles').select('subscription_tier, subscription_expires_at, subscription_interval').eq('id', userId).maybeSingle();
          const row = prof as { subscription_tier?: string; subscription_expires_at?: string | null; subscription_interval?: string | null } | null;
          const tier = (row?.subscription_tier ?? '').toString().toLowerCase();
          const interval = (row?.subscription_interval ?? '').toString().toLowerCase();
          const exp = row?.subscription_expires_at;
          const notExpired = !exp || new Date(exp) > new Date();
          // Treat as premium if tier is premium, or if they have a paid interval (some webhooks set interval but not tier)
          const hasPaidInterval = ['monthly', 'annually', 'annual', 'yearly'].includes(interval);
          if ((tier === 'premium' || hasPaidInterval) && notExpired) allowed = true;
        }
        if (!allowed) return { success: false, message: '', error: 'You have reached the limit for dashboard widgets on your current plan. To add more widgets, you can upgrade to a Premium monthly or Premium yearly subscription.' };
        const widget = await createWidget(userId, kind, (p?.config as any) ?? {});
        if (!widget) return { success: false, message: '', error: 'Widget already exists or failed to create.' };
        return { success: true, message: `Added "${kind.replace(/_/g, ' ')}" widget to your dashboard.` };
      }

      case 'delete_widget': {
        const p = params as AkiliParams['delete_widget'];
        if (p?.widget_id) {
          const ok = await deleteWidget(p.widget_id);
          return { success: ok, message: ok ? 'Widget removed.' : 'Widget not found.', error: ok ? undefined : 'Delete failed' };
        }
        if (p?.kind) {
          const widgets = await listWidgets(userId);
          const w = widgets.find((x) => x.kind === p.kind);
          if (!w) return { success: false, message: '', error: 'No widget of that type found.' };
          const ok = await deleteWidget(w.id);
          return { success: ok, message: ok ? 'Widget removed.' : 'Failed to remove.', error: ok ? undefined : 'Delete failed' };
        }
        return { success: false, message: '', error: 'widget_id or kind required' };
      }

      case 'update_profile': {
        const p = params as AkiliParams['update_profile'] & { income?: number | string };
        const updates: Record<string, unknown> = {};
        const rawIncome = p?.monthly_income ?? p?.income;
        const incomeVal = typeof rawIncome === 'number' ? rawIncome : (typeof rawIncome === 'string' ? parseFloat(String(rawIncome).replace(/[,\s]/g, '')) : NaN);
        if (!isNaN(incomeVal) && incomeVal >= 0) updates.monthly_income = incomeVal;
        if (p?.currency?.trim()) updates.currency = p.currency.trim();
        if (p?.risk_tolerance && ['conservative', 'moderate', 'aggressive'].includes(p.risk_tolerance))
          updates.risk_tolerance = p.risk_tolerance;
        if (p?.country?.trim()) updates.country = p.country.trim();
        if (Object.keys(updates).length === 0) return { success: false, message: '', error: 'Nothing to update' };
        const { error } = await (supabase as any).from('profiles').update(updates).eq('id', userId);
        if (error) return { success: false, message: '', error: error.message };
        return { success: true, message: 'Profile updated.' };
      }

      case 'create_goal': {
        const p = params as AkiliParams['create_goal'];
        if (!p?.title?.trim()) return { success: false, message: '', error: 'Goal title is required' };
        const allowedPeriods: GoalPeriodType[] = ['yearly', 'quarterly', 'monthly', 'weekly', 'daily'];
        const raw = (p.period_type ?? 'yearly').toString().toLowerCase().trim();
        const periodType = allowedPeriods.includes(raw as GoalPeriodType) ? (raw as GoalPeriodType) : 'yearly';
        let periodValue = p.period_value?.trim();
        if (!periodValue) {
          if (periodType === 'yearly') periodValue = periodValueYearly();
          else if (periodType === 'quarterly') periodValue = periodValueQuarterly();
          else if (periodType === 'monthly') periodValue = periodValueMonthly();
          else if (periodType === 'weekly') periodValue = periodValueWeekly();
          else periodValue = periodValueDaily();
        }
        const category = p.category && ['financial', 'health', 'personal', 'career', 'learning', 'other'].includes(p.category) ? p.category : null;
        let bankAccountId: string | null = null;
        if (p.account_name?.trim()) {
          const acc = await getAccountByIdOrName(userId, undefined, p.account_name.trim());
          bankAccountId = acc?.id ?? null;
        }
        let budgetId: string | null = null;
        if (p.budget_name?.trim()) {
          const bud = await getBudgetByIdOrName(userId, undefined, p.budget_name.trim());
          budgetId = bud?.id ?? null;
        }
        const { goal, error } = await createGoal(userId, {
          title: p.title.trim(),
          description: p.description?.trim() || null,
          period_type: periodType,
          period_value: periodValue,
          category: category as GoalCategory | null,
          target_amount: typeof p.target_amount === 'number' ? p.target_amount : null,
          currency: p.currency?.trim() || null,
          due_date: p.due_date?.trim() || null,
          bank_account_id: bankAccountId,
          budget_id: budgetId,
          monthly_savings_target: typeof p.monthly_savings_target === 'number' ? p.monthly_savings_target : null,
          reminder_enabled: !!p.reminder_enabled,
          reminder_days_before: typeof p.reminder_days_before === 'number' ? p.reminder_days_before : 1,
        });
        if (error) return { success: false, message: '', error };
        return { success: true, message: `Goal "${goal!.title}" added for ${periodType} ${periodValue}.` };
      }

      case 'update_goal': {
        const p = params as AkiliParams['update_goal'];
        const goal = await getGoalByIdOrTitle(userId, p?.goal_id, p?.goal_title);
        if (!goal) return { success: false, message: '', error: 'Goal not found' };
        const updates: Record<string, unknown> = {};
        if (p?.title?.trim()) updates.title = p.title.trim();
        if (p?.description !== undefined) updates.description = p.description?.trim() || null;
        if (typeof p?.target_amount === 'number') updates.target_amount = p.target_amount;
        if (p?.currency !== undefined) updates.currency = p.currency?.trim() || null;
        if (p?.due_date !== undefined) updates.due_date = p.due_date?.trim() || null;
        if (p?.monthly_savings_target !== undefined) updates.monthly_savings_target = p.monthly_savings_target;
        if (p?.reminder_enabled !== undefined) updates.reminder_enabled = p.reminder_enabled;
        if (typeof p?.reminder_days_before === 'number') updates.reminder_days_before = p.reminder_days_before;
        if (p?.account_name !== undefined) {
          const acc = await getAccountByIdOrName(userId, undefined, p.account_name.trim());
          updates.bank_account_id = acc?.id ?? null;
        }
        if (p?.budget_name !== undefined) {
          const bud = await getBudgetByIdOrName(userId, undefined, p.budget_name.trim());
          updates.budget_id = bud?.id ?? null;
        }
        if (Object.keys(updates).length === 0) return { success: false, message: '', error: 'Nothing to update' };
        const { error } = await updateGoal(userId, goal.id, updates as any);
        if (error) return { success: false, message: '', error };
        return { success: true, message: `Goal "${goal.title}" updated.` };
      }

      case 'add_goal_progress': {
        const p = params as AkiliParams['add_goal_progress'];
        const goal = await getGoalByIdOrTitle(userId, p?.goal_id, p?.goal_title);
        if (!goal) return { success: false, message: '', error: 'Goal not found' };
        const amount = typeof p?.amount === 'number' ? p.amount : parseFloat(String(p?.amount ?? ''));
        if (!amount || amount <= 0) return { success: false, message: '', error: 'Amount must be a positive number' };
        const { success, error } = await addGoalProgress(userId, goal.id, amount);
        if (!success) return { success: false, message: '', error: error ?? 'Failed' };
        return { success: true, message: `Added ${goal.currency ?? 'USD'} ${amount.toLocaleString()} to "${goal.title}". 🎯` };
      }

      case 'complete_goal': {
        const p = params as AkiliParams['complete_goal'];
        const goal = await getGoalByIdOrTitle(userId, p?.goal_id, p?.goal_title);
        if (!goal) return { success: false, message: '', error: 'Goal not found' };
        const { success, error } = await completeGoal(userId, goal.id);
        if (!success) return { success: false, message: '', error: error ?? 'Failed' };
        return { success: true, message: `Congrats! Goal "${goal.title}" marked complete. 🎉` };
      }

      case 'delete_goal': {
        const p = params as AkiliParams['delete_goal'];
        const goal = await getGoalByIdOrTitle(userId, p?.goal_id, p?.goal_title);
        if (!goal) return { success: false, message: '', error: 'Goal not found' };
        const { success, error } = await deleteGoal(userId, goal.id);
        if (!success) return { success: false, message: '', error: error ?? 'Failed' };
        return { success: true, message: `Goal "${goal.title}" deleted.` };
      }

      case 'add_bill': {
        const p = params as AkiliParams['add_bill'];
        if (!p?.name?.trim() || typeof p?.amount !== 'number' || !p?.due_date)
          return { success: false, message: '', error: 'Bill name, amount, and due_date required' };
        const currency = (p.currency ?? 'USD').trim() || 'USD';
        const recurrence = p.recurrence && ['none', 'monthly', 'yearly'].includes(p.recurrence) ? p.recurrence : 'monthly';
        let dueDate = p.due_date.trim();
        const today = new Date().toISOString().slice(0, 10);
        if (dueDate < today && recurrence !== 'none') {
          const [y, m, d] = dueDate.split('-').map(Number);
          const now = new Date();
          let next = new Date(y, m - 1, d);
          while (next <= now) {
            if (recurrence === 'monthly') next.setMonth(next.getMonth() + 1);
            else next.setFullYear(next.getFullYear() + 1);
          }
          dueDate = next.toISOString().slice(0, 10);
        }
        const { bill, error } = await createBill(userId, {
          name: p.name.trim(),
          amount: p.amount,
          currency,
          due_date: dueDate,
          recurrence,
        });
        if (error) return { success: false, message: '', error };
        const billId = bill?.id;
        return {
          success: true,
          message: `Added bill "${bill!.name}" — ${currency} ${p.amount.toLocaleString()} due ${dueDate} (${recurrence}).`,
          undo: billId
            ? { action: 'delete_bill', params: { bill_id: billId }, label: 'Undo add bill' }
            : undefined,
        };
      }

      case 'mark_bill_paid': {
        const p = params as AkiliParams['mark_bill_paid'];
        const active = await getActiveBudgetForToday(userId);
        const opts = active
          ? { budgetId: active.id, budgetStartDate: active.start_date, budgetEndDate: active.end_date }
          : undefined;
        const undoBudgetId = active?.id ?? null;
        if (p?.bill_id) {
          const { ok, error } = await markBillAsPaid(userId, p.bill_id, opts);
          return {
            success: ok,
            message: ok ? 'Bill marked as paid.' : (error ?? 'Failed'),
            error: ok ? undefined : error,
            undo: ok && undoBudgetId
              ? { action: 'revert_bill_paid', params: { bill_id: p.bill_id, budget_id: undoBudgetId }, label: 'Undo mark paid' }
              : undefined,
          };
        }
        if (p?.bill_name) {
          const bills = await listBills(userId);
          const bill = bills.find((b) => b.name.toLowerCase().includes(p.bill_name!.toLowerCase()));
          if (!bill) return { success: false, message: '', error: 'Bill not found' };
          const { ok, error } = await markBillAsPaid(userId, bill.id, opts);
          return {
            success: ok,
            message: ok ? `Bill "${bill.name}" marked as paid.` : (error ?? 'Failed'),
            error: ok ? undefined : error,
            undo: ok && undoBudgetId
              ? { action: 'revert_bill_paid', params: { bill_id: bill.id, budget_id: undoBudgetId }, label: 'Undo mark paid' }
              : undefined,
          };
        }
        return { success: false, message: '', error: 'bill_id or bill_name required' };
      }

      case 'revert_bill_paid': {
        const p = params as AkiliParams['revert_bill_paid'];
        const opts = p?.budget_id ? { budgetId: p.budget_id } : await getActiveBudgetForToday(userId).then((b) => (b ? { budgetId: b.id } : undefined));

        if (p?.bill_id) {
          const { ok, error } = await revertBillPaid(userId, p.bill_id, opts);
          return {
            success: ok,
            message: ok ? 'Bill reverted to unpaid.' : (error ?? 'Failed'),
            error: ok ? undefined : error,
          };
        }
        if (p?.bill_name) {
          const bills = await listBills(userId);
          const bill = bills.find((b) => b.name.toLowerCase().includes(p.bill_name!.toLowerCase()));
          if (!bill) return { success: false, message: '', error: 'Bill not found' };
          const { ok, error } = await revertBillPaid(userId, bill.id, opts);
          return {
            success: ok,
            message: ok ? `Bill "${bill.name}" reverted to unpaid.` : (error ?? 'Failed'),
            error: ok ? undefined : error,
          };
        }
        return { success: false, message: '', error: 'bill_id or bill_name required' };
      }

      case 'delete_bill': {
        const p = params as AkiliParams['delete_bill'];
        if (p?.bill_id) {
          const ok = await deleteBill(userId, p.bill_id);
          return { success: ok, message: ok ? 'Bill removed.' : 'Bill not found.', error: ok ? undefined : 'Delete failed' };
        }
        if (p?.bill_name) {
          const bills = await listBills(userId);
          const bill = bills.find((b) => b.name.toLowerCase().includes(p.bill_name!.toLowerCase()));
          if (!bill) return { success: false, message: '', error: 'Bill not found' };
          const ok = await deleteBill(userId, bill.id);
          return { success: ok, message: ok ? `Bill "${bill.name}" removed.` : 'Delete failed.', error: ok ? undefined : 'Delete failed' };
        }
        return { success: false, message: '', error: 'bill_id or bill_name required' };
      }

      case 'add_budget_category': {
        const p = params as AkiliParams['add_budget_category'];
        if (!p?.category_name?.trim() || typeof p?.planned_amount !== 'number')
          return { success: false, message: '', error: 'category_name and planned_amount required' };
        const budget = await getBudgetByIdOrName(userId, p.budget_id, p.budget_name);
        if (!budget) return { success: false, message: '', error: 'Budget not found' };
        const { error } = await (supabase as any).from('budget_categories').insert({
          budget_id: budget.id,
          name: p.category_name.trim(),
          planned_amount: p.planned_amount,
          spent_amount: 0,
        });
        if (error) return { success: false, message: '', error: error.message };
        return { success: true, message: `Added category "${p.category_name.trim()}" (${p.planned_amount.toLocaleString()}) to budget "${budget.name}".` };
      }

      case 'share_budget': {
        const p = params as AkiliParams['share_budget'];
        const budget = await getBudgetByIdOrName(userId, p?.budget_id, p?.budget_name);
        if (!budget) return { success: false, message: '', error: 'Budget not found' };
        const result = await getShareLink(budget.id);
        if (!result) return { success: false, message: '', error: 'Could not get share link' };
        return { success: true, message: `Share link for "${budget.name}": ${result.link}\n\nShare this link with household members so they can join and view the budget.` };
      }

      case 'add_holding': {
        const p = params as AkiliParams['add_holding'];
        if (!p?.symbol?.trim() || typeof p?.quantity !== 'number' || typeof p?.avg_cost !== 'number')
          return { success: false, message: '', error: 'symbol, quantity, and avg_cost required' };
        const symbol = p.symbol.trim().toUpperCase();
        const quantity = Number(p.quantity);
        const avg_cost = Number(p.avg_cost);
        if (quantity <= 0 || avg_cost < 0)
          return { success: false, message: '', error: 'quantity must be positive, avg_cost non-negative' };
        const currency = (p.currency ?? 'USD').trim() || 'USD';
        const asset_type = p.asset_type && ['stock', 'etf', 'mutual_fund', 'bond', 'cash', 'real_estate', 'farming', 'business', 'other'].includes(p.asset_type) ? p.asset_type : 'stock';
        const holding = await addHolding(userId, { symbol, quantity, avg_cost, asset_type, currency });
        if (!holding) return { success: false, message: '', error: 'Failed to add holding' };
        return { success: true, message: `Added ${quantity} ${symbol} @ ${currency} ${avg_cost.toLocaleString()} avg to your portfolio.` };
      }

      case 'delete_holding': {
        const p = params as AkiliParams['delete_holding'];
        if (p?.holding_id) {
          await deleteHolding(userId, p.holding_id);
          return { success: true, message: 'Holding removed from your portfolio.' };
        }
        if (p?.symbol?.trim()) {
          const holdings = await listHoldings(userId);
          const match = holdings.find((h) => h.symbol.toUpperCase() === p!.symbol!.trim().toUpperCase());
          if (!match) return { success: false, message: '', error: `No holding with symbol "${p.symbol}" found` };
          await deleteHolding(userId, match.id);
          return { success: true, message: `Removed ${match.symbol} from your portfolio.` };
        }
        return { success: false, message: '', error: 'holding_id or symbol required' };
      }

      default:
        return { success: false, message: '', error: `Unknown action: ${action}` };
    }
  } catch (e) {
    const err = e instanceof Error ? e.message : 'Unknown error';
    return { success: false, message: '', error: err };
  }
}

const AKILI_ACTION_PREFIX = 'AKILI_ACTION:';

const CONFIRM_TRIGGERS = /^(yes|yeah|yep|ok|okay|do\s*it|add\s*it|add\s*that|sounds\s*good|go\s*ahead|please|sure|correct|fix\s*it)$/i;

/**
 * Fallback: parse user message (and optionally recent messages) for bill-add intent when AI didn't output AKILI_ACTION.
 * Handles: explicit "add bill X 3000 KES..." and contextual "Add it" / "Yes" after user described a bill earlier.
 */
export function tryParseBillFromUserMessage(
  userMessage: string,
  recentMessages?: { role: string; content: string }[]
): { name: string; amount: number; due_date: string; recurrence: BillRecurrence; currency: string } | null {
  const list = recentMessages ?? [];
  const recentUser = list.filter((m) => m.role === 'user').map((m) => m.content);
  const toSearch = [userMessage, ...recentUser.slice(-4)];
  for (const msg of toSearch) {
    const parsed = tryParseSingleMessage(msg);
    if (parsed) return parsed;
  }
  if (CONFIRM_TRIGGERS.test(userMessage.trim()) && recentUser.length > 0) {
    const merged = recentUser.slice(-2).join(' ');
    const parsed = tryParseSingleMessage(merged);
    if (parsed) return parsed;
  }
  return null;
}

function tryParseSingleMessage(userMessage: string): { name: string; amount: number; due_date: string; recurrence: BillRecurrence; currency: string } | null {
  const lower = userMessage.toLowerCase().trim();
  if (!/add|bill|amount|due|kes|usd|\d{4}-\d{2}-\d{2}/i.test(userMessage)) return null;
  let name = '';
  let amount = 0;
  let dueDate = '';
  let recurrence: BillRecurrence = 'monthly';
  let currency = 'KES';
  const curMatch = userMessage.match(/\b(KES|USD|EUR|GBP)\b/i);
  if (curMatch) currency = curMatch[1]!.toUpperCase();
  const amtMatch = userMessage.match(/(?:amount|kes|usd)[:\s]+([\d,]+(?:\.\d+)?)|([\d,]+(?:\.\d+)?)\s*(?:kes|usd|eur|gbp)/i) ?? userMessage.match(/\b([\d,]+(?:\.\d+)?)\s*(?:kes|usd|eur|gbp)/i) ?? userMessage.match(/\b([\d,]+(?:\.\d+)?)\b/);
  if (amtMatch) amount = parseFloat((amtMatch[1] ?? amtMatch[2] ?? amtMatch[1] ?? '0').replace(/,/g, ''));
  const dateMatch = userMessage.match(/(?:due\s*date|date)[:\s]*(\d{4}-\d{2}-\d{2})/i) ?? userMessage.match(/(\d{4}-\d{2}-\d{2})/);
  if (dateMatch) dueDate = (dateMatch[1] ?? dateMatch[0])!;
  if (/recurring|monthly|yearly|once|one-time|none/i.test(lower)) {
    if (/yearly|annual/i.test(lower)) recurrence = 'yearly';
    else if (/once|one-time|none|single/i.test(lower)) recurrence = 'none';
    else recurrence = 'monthly';
  }
  const nameFromLabel = userMessage.match(/(?:bill\s*name|name)[:\s]+([^\n,]+?)(?:\s+amount|\s+due|$)/i);
  if (nameFromLabel) name = nameFromLabel[1]!.trim();
  if (!name) {
    const keywords = /^(add|bill|amount|due|date|kes|usd|eur|gbp|recurring|monthly|yearly|once|one-time|none|single|a|the)$/i;
    const parts = userMessage.replace(/,/g, ' ').split(/\s+/).filter(Boolean);
    const nameParts: string[] = [];
    for (const p of parts) {
      if (keywords.test(p)) continue;
      if (/^\d+$/.test(p) || /^\d+\.\d+$/.test(p) || /^\d{4}-\d{2}-\d{2}$/.test(p)) break;
      nameParts.push(p);
    }
    name = nameParts.join(' ').trim();
  }
  if (!name) name = 'Bill';
  if (amount <= 0) return null;
  if (!dueDate) {
    const today = new Date();
    dueDate = today.toISOString().slice(0, 10);
  }
  return { name, amount, due_date: dueDate, recurrence, currency };
}

const QUOTE_NORMALIZER = (s: string) =>
  s.replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/\u00A0/g, ' ');

function parseNumberLoose(s: string): number | null {
  const normalized = s.replace(/,/g, '').trim();
  const num = parseFloat(normalized);
  return Number.isFinite(num) ? num : null;
}

/**
 * Local fallback: parse account creation from messages like
 * "Add account NCBA Checking as checking with balance 0 KES".
 */
export function tryParseCreateAccountFromUserMessage(
  userMessage: string,
  recentMessages?: { role: string; content: string }[],
  knownAccounts?: { name: string }[]
): AkiliParams['create_account'] | null {
  const all = [userMessage, ...(recentMessages ?? []).map((m) => m.content).slice(-3)]
    .map(QUOTE_NORMALIZER)
    .join(' ');
  const lower = all.toLowerCase();
  if (!/add\s+account|create\s+account|new\s+account/i.test(all)) return null;

  const nameMatch =
    all.match(/account\s+["“”']?([^"“”'\n]+?)["“”']?\s*(?:as|with|for|$)/i) ??
    all.match(/create\s+account\s+["“”']?([^"“”'\n]+?)["“”']?/i);
  const typeMatch = all.match(/\b(checking|savings|credit|investment|other)\b/i);
  const balanceMatch = all.match(/balance\s*[:\s]+([\d,]+(?:\.\d+)?)/i) ?? all.match(/\bwith\s+balance\s+([\d,]+(?:\.\d+)?)/i);
  const currencyMatch = all.match(/\b(KES|USD|EUR|GBP)\b/i);

  const name = nameMatch?.[1]?.trim();
  if (!name || name.length < 2) return null;

  const knownName = (knownAccounts ?? [])
    .map((a) => QUOTE_NORMALIZER(a.name))
    .find((a) => a.toLowerCase() === name.toLowerCase() || lower.includes(a.toLowerCase()));

  const balance = balanceMatch ? parseNumberLoose(balanceMatch[1] ?? '') : null;
  const currency = currencyMatch?.[1]?.toUpperCase() ?? undefined;
  const account_type = typeMatch?.[1] ? (typeMatch[1].toLowerCase() as any) : 'other';

  return {
    name: knownName ?? name,
    account_type,
    balance: balance ?? 0,
    currency,
  } as AkiliParams['create_account'];
}

/**
 * Local fallback: parse a transaction from messages like
 * "Add a withdrawal 3000 KES from NCBA Checking on 2026-03-25 note Rent".
 */
export function tryParseTransactionFromUserMessage(
  userMessage: string,
  recentMessages?: { role: string; content: string }[],
  knownAccounts?: { id?: string; name: string }[]
): AkiliParams['add_transaction'] | null {
  const all = [userMessage, ...(recentMessages ?? []).map((m) => m.content).slice(-3)]
    .map(QUOTE_NORMALIZER)
    .join(' ');
  const lower = all.toLowerCase();

  const isAddTx = /add\s+(a\s+)?(deposit|withdrawal|transfer)|record\s+(a\s+)?(deposit|withdrawal|transfer)/i.test(all)
    || /(deposit|withdrawal|transfer)\b/i.test(all);
  if (!isAddTx) return null;

  let type: TransactionType | null = null;
  if (/withdrawal/i.test(lower)) type = 'withdrawal';
  else if (/deposit/i.test(lower)) type = 'deposit';
  else if (/transfer/i.test(lower)) type = 'transfer';
  if (!type) return null;

  const amountMatch =
    all.match(/(?:amount|kes|usd|eur|gbp)[:\s]+([\d,]+(?:\.\d+)?)/i) ??
    all.match(/(\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?\s*(KES|USD|EUR|GBP)?/i);
  const amount = amountMatch ? parseNumberLoose(amountMatch[1] ?? '') : null;
  if (!amount || amount <= 0) return null;

  const dateMatch = all.match(/\b(\d{4}-\d{2}-\d{2})\b/);
  const date = dateMatch?.[1] ?? new Date().toISOString().slice(0, 10);

  const noteMatch = all.match(/\bnote\b[:\s]+(.+?)(?:\s+\bon\s+\d{4}-\d{2}-\d{2}\b|\s+\bfrom\b|\s+\bto\b|$)/i);
  const note = noteMatch?.[1]?.trim() || undefined;

  let fromName: string | null = null;
  let toName: string | null = null;

  if (type === 'transfer') {
    const transferMatch = all.match(/\btransfer\b.*\bfrom\b\s+["“”']?([^"“”'\n]+?)["“”']?.*\bto\b\s+["“”']?([^"“”'\n]+?)["“”']?/i);
    fromName = transferMatch?.[1]?.trim() ?? null;
    toName = transferMatch?.[2]?.trim() ?? null;
  } else {
    const fromMatch = all.match(/\bfrom\b\s+["“”']?([^"“”'\n]+?)["“”']?(?:\s+\bon\b|\s+\bwith\b|$)/i);
    fromName = fromMatch?.[1]?.trim() ?? null;
  }

  if (!fromName || fromName.length < 2) return null;

  const accountName = (knownAccounts ?? [])
    .map((a) => ({ name: QUOTE_NORMALIZER(a.name), id: a.id }))
    .find((a) => a.name.toLowerCase() === fromName!.toLowerCase() || lower.includes(a.name.toLowerCase()))
    ?.name ?? fromName;

  return {
    account_name: accountName,
    type,
    amount,
    note,
    date,
    ...(type === 'transfer' && toName && toName.length > 1
      ? { transfer_to_account_name: toName }
      : {}),
  } as AkiliParams['add_transaction'];
}

/**
 * Fallback: infer action from the AI reply + user message when the model forgets to emit AKILI_ACTION.
 * Covers link_budget, delete_account, delete_bill, mark_bill_paid, and other common intents.
 */
export function tryInferActionFromReply(
  aiReply: string,
  userMessage: string,
  recentMessages?: { role: string; content: string }[],
  context?: { accounts?: { name: string }[]; budgets?: { name: string }[] }
): ParsedAkiliAction[] {
  const actions: ParsedAkiliAction[] = [];
  const normalizeQuotes = (s: string) =>
    s.replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/\u00A0/g, ' ');

  const userNorm = normalizeQuotes(userMessage);
  const aiNorm = normalizeQuotes(aiReply);

  const combined = `${userNorm} ${aiNorm}`.toLowerCase();
  const recentUser = (recentMessages ?? [])
    .filter((m) => m.role === 'user')
    .map((m) => normalizeQuotes(m.content))
    .slice(-4);
  const allText = [userNorm, ...recentUser, aiNorm].join(' ');
  const allLower = allText.toLowerCase();

  // Resolve names from context first (more reliable than regex, and handles curly quotes).
  const knownAccounts = (context?.accounts ?? []).map((a) => normalizeQuotes(a.name)).filter(Boolean);
  const knownBudgets = (context?.budgets ?? []).map((b) => normalizeQuotes(b.name)).filter(Boolean);

  if (/link.*(budget|the budget).*(account|ncba|equity|mpesa|kcb|stanbic|coop|absa)/i.test(allText) ||
      /link.*(account|ncba|equity|mpesa|kcb|stanbic|coop|absa).*(budget|the budget)/i.test(allText)) {
    let accountName: string | null = null;
    for (const a of knownAccounts) {
      const aLower = a.toLowerCase();
      if (aLower.length > 2 && allLower.includes(aLower)) {
        accountName = a;
        break;
      }
    }

    let budgetName: string | null = null;
    for (const b of knownBudgets) {
      const bLower = b.toLowerCase();
      if (bLower.length > 2 && allLower.includes(bLower)) {
        budgetName = b;
        break;
      }
    }

    // Fallback regex only if we couldn't resolve from context.
    if (!accountName) {
      const accMatch =
        allText.match(
          /(?:with\s+(?:the\s+)?|to\s+(?:the\s+)?|link\s+(?:the\s+)?)?["“”']?([A-Z][A-Za-z0-9 ]+?)["“”']?\s*(?:account|$)/i
        ) ?? allText.match(/(?:account\s*(?:called|named)?\s*)["“”']?([A-Z][A-Za-z0-9 ]+?)["“”']?/i);
      accountName = accMatch?.[1]?.replace(/\b(the|my|with|to|link|account)\b/gi, '').trim() ?? null;

      if (!budgetName) {
        const budgetMatch = allText.match(/budget\s*(?:called|named)?\s*["“”']([^"“”']+)["“”']?/i);
        budgetName = budgetMatch?.[1]?.trim() ?? null;
      }
    }

    if (accountName && accountName.length > 1) {
      actions.push({
        action: 'link_budget',
        params: {
          account_name: accountName,
          ...(budgetName ? { budget_name: budgetName.trim() } : {}),
        } as AkiliParams['link_budget'],
      });
    }
  }

  if (actions.length === 0 && /delet|remov|unlink/i.test(combined) && /account/i.test(combined)) {
    const nameMatch = allText.match(/(?:delete|remove)\s+(?:my\s+)?[""]?([A-Za-z0-9 ]+?)[""]?\s*account/i)
      ?? allText.match(/account\s+[""]?([A-Za-z0-9 ]+?)[""]?/i);
    if (nameMatch?.[1]) {
      const name = nameMatch[1].replace(/\b(the|my)\b/gi, '').trim();
      if (name.length > 1) {
        actions.push({ action: 'delete_account', params: { account_name: name } as AkiliParams['delete_account'] });
      }
    }
  }

  if (actions.length === 0 && /mark.*paid|paid.*bill/i.test(combined)) {
    const nameMatch = allText.match(/(?:mark|pay)\s+(?:the\s+)?[""]?([A-Za-z0-9 ]+?)[""]?\s*(?:as\s+)?paid/i)
      ?? allText.match(/bill\s+[""]?([A-Za-z0-9 ]+?)[""]?\s*(?:as\s+)?paid/i);
    if (nameMatch?.[1]) {
      const name = nameMatch[1].replace(/\b(the|my|bill)\b/gi, '').trim();
      if (name.length > 1) {
        actions.push({ action: 'mark_bill_paid', params: { bill_name: name } as AkiliParams['mark_bill_paid'] });
      }
    }
  }

  if (actions.length === 0 && /delet|remov/i.test(combined) && /bill/i.test(combined)) {
    const nameMatch = allText.match(/(?:delete|remove)\s+(?:the\s+)?(?:my\s+)?[""]?([A-Za-z0-9 ]+?)[""]?\s*bill/i)
      ?? allText.match(/bill\s+[""]?([A-Za-z0-9 ]+?)[""]?/i);
    if (nameMatch?.[1]) {
      const name = nameMatch[1].replace(/\b(the|my)\b/gi, '').trim();
      if (name.length > 1) {
        actions.push({ action: 'delete_bill', params: { bill_name: name } as AkiliParams['delete_bill'] });
      }
    }
  }

  if (actions.length === 0 && /delet|remov/i.test(combined) && /budget/i.test(combined)) {
    const nameMatch = allText.match(/(?:delete|remove)\s+(?:the\s+)?(?:my\s+)?[""]?([A-Za-z0-9 ]+?)[""]?\s*budget/i)
      ?? allText.match(/budget\s+[""]?([A-Za-z0-9 ]+?)[""]?/i);
    if (nameMatch?.[1]) {
      const name = nameMatch[1].replace(/\b(the|my)\b/gi, '').trim();
      if (name.length > 1) {
        actions.push({ action: 'delete_budget', params: { budget_name: name } as AkiliParams['delete_budget'] });
      }
    }
  }

  if (actions.length === 0 && /unlink/i.test(combined) && /budget/i.test(combined)) {
    const budgetMatch = allText.match(/budget\s*(?:called|named)?\s*[""]([^""]+)[""]?/i);
    actions.push({
      action: 'link_budget',
      params: {
        unlink: true,
        ...(budgetMatch?.[1] ? { budget_name: budgetMatch[1].trim() } : {}),
      } as AkiliParams['link_budget'],
    });
  }

  return actions;
}

export type ParsedAkiliAction = { action: AkiliAction; params: AkiliParams[keyof AkiliParams] };

export function parseAkiliAction(reply: string): { action: AkiliAction; params: AkiliParams[keyof AkiliParams]; cleanReply: string } | null {
  const all = parseAllAkiliActions(reply);
  if (all.actions.length === 0) return null;
  const first = all.actions[0]!;
  return {
    action: first.action,
    params: first.params,
    cleanReply: all.cleanReply,
  };
}

/**
 * Extract all AKILI_ACTION blocks from a reply (e.g. multiple create_goal when user asks for several goals).
 */
export function parseAllAkiliActions(reply: string): {
  actions: ParsedAkiliAction[];
  cleanReply: string;
} {
  const actions: ParsedAkiliAction[] = [];
  let remaining = reply;
  let cleanParts: string[] = [];

  while (true) {
    const idx = remaining.indexOf(AKILI_ACTION_PREFIX);
    if (idx === -1) {
      cleanParts.push(remaining.trim());
      break;
    }
    cleanParts.push(remaining.slice(0, idx).trim());
    const after = remaining.slice(idx + AKILI_ACTION_PREFIX.length);
    const end = after.indexOf('\n');
    const line = end === -1 ? after.trim() : after.slice(0, end).trim();
    try {
      const json = JSON.parse(line) as { action?: string; params?: Record<string, unknown> };
      const action = json?.action as AkiliAction | undefined;
      const params = json?.params;
      if (action && typeof params === 'object') {
        actions.push({ action, params });
      }
    } catch {
      /* skip malformed block */
    }
    remaining = end === -1 ? '' : after.slice(end);
  }

  const cleanReply = cleanParts
    .join('\n\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return { actions, cleanReply };
}
