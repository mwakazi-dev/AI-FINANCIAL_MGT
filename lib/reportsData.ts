/**
 * Reports data: date range helpers, filtering, comparison periods, projections.
 */
import { supabase } from '@/lib/supabase';
import type { BankAccount } from '@/types/database';

export type DateRangePreset = '30d' | '3m' | '6m' | '1y';

export function getDateRangeForPreset(preset: DateRangePreset): { start: string; end: string } {
  const end = new Date();
  const start = new Date();
  switch (preset) {
    case '30d':
      start.setDate(start.getDate() - 30);
      break;
    case '3m':
      start.setMonth(start.getMonth() - 3);
      break;
    case '6m':
      start.setMonth(start.getMonth() - 6);
      break;
    case '1y':
      start.setFullYear(start.getFullYear() - 1);
      break;
    default:
      start.setMonth(start.getMonth() - 3);
  }
  return {
    start: start.toISOString().slice(0, 10),
    end: end.toISOString().slice(0, 10),
  };
}

/** Get previous period of same length for comparison */
export function getPreviousPeriod(start: string, end: string): { start: string; end: string } {
  const startD = new Date(start);
  const endD = new Date(end);
  const diffMs = endD.getTime() - startD.getTime();
  const prevEnd = new Date(startD);
  prevEnd.setDate(prevEnd.getDate() - 1);
  const prevStart = new Date(prevEnd.getTime() - diffMs);
  return {
    start: prevStart.toISOString().slice(0, 10),
    end: prevEnd.toISOString().slice(0, 10),
  };
}

export type CategoryData = { id: string; name: string; spent: number };
export type IncomeVsExpenseRow = { month: string; income: number; expense: number };
export type ProjectionRow = { month: string; projectedIncome: number; projectedExpense: number };

export type ReportsData = {
  categoryData: CategoryData[];
  incomeVsExpense: IncomeVsExpenseRow[];
  prevIncomeVsExpense: IncomeVsExpenseRow[] | null;
  accounts: BankAccount[];
  projections: ProjectionRow[];
};

export async function loadReportsData(
  userId: string,
  options: {
    dateRange: DateRangePreset;
    compareWithPrevious: boolean;
  }
): Promise<ReportsData> {
  const { start, end } = getDateRangeForPreset(options.dateRange);
  const { start: prevStart, end: prevEnd } = options.compareWithPrevious
    ? getPreviousPeriod(start, end)
    : { start: '', end: '' };

  const [budgetsRes, txRes, prevTxRes, accRes] = await Promise.all([
    supabase.from('budgets').select('id').eq('user_id', userId).order('created_at', { ascending: false }).limit(1),
    (supabase as any)
      .from('account_transactions')
      .select('transaction_date, type, amount, budget_category_id')
      .eq('user_id', userId)
      .gte('transaction_date', start)
      .lte('transaction_date', end)
      .order('transaction_date', { ascending: false }),
    options.compareWithPrevious && prevStart && prevEnd
      ? (supabase as any)
          .from('account_transactions')
          .select('transaction_date, type, amount')
          .eq('user_id', userId)
          .gte('transaction_date', prevStart)
          .lte('transaction_date', prevEnd)
          .order('transaction_date', { ascending: false })
      : Promise.resolve({ data: [] }),
    (supabase as any).from('bank_accounts').select('*').eq('user_id', userId),
  ]);

  const budgetId = (budgetsRes.data?.[0] as { id: string } | undefined)?.id;
  const transactions = (txRes.data ?? []) as {
    transaction_date: string;
    type: string;
    amount: number;
    budget_category_id?: string;
  }[];
  const prevTransactions = (prevTxRes?.data ?? []) as { transaction_date: string; type: string; amount: number }[];
  const accList = (accRes.data ?? []) as BankAccount[];

  // Category data: from budget_categories for current budget; filter by date via linked tx if possible
  let categoryData: CategoryData[] = [];
  if (budgetId) {
    const { data: cats } = await supabase
      .from('budget_categories')
      .select('id, name, spent_amount')
      .eq('budget_id', budgetId);
    const catList = (cats ?? []) as { id: string; name: string; spent_amount: number }[];
    // spent_amount is cumulative; for date-filtered we'd need tx-level. Use spent_amount as approximation for now
    categoryData = catList
      .map((c) => ({ id: c.id, name: c.name, spent: Number(c.spent_amount) || 0 }))
      .filter((c) => c.spent > 0);
  }

  const byMonth: Record<string, { income: number; expense: number }> = {};
  transactions.forEach((tx) => {
    const month = tx.transaction_date?.slice(0, 7) ?? '';
    if (!month) return;
    if (!byMonth[month]) byMonth[month] = { income: 0, expense: 0 };
    const amt = Number(tx.amount) || 0;
    if (tx.type === 'deposit') byMonth[month].income += amt;
    else if (tx.type === 'withdrawal') byMonth[month].expense += amt;
  });
  const incomeVsExpense = Object.entries(byMonth)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, v]) => ({ month: month.slice(5) + '/' + month.slice(2, 4), income: v.income, expense: v.expense }));

  let prevIncomeVsExpense: IncomeVsExpenseRow[] | null = null;
  if (options.compareWithPrevious && prevTransactions.length > 0) {
    const prevByMonth: Record<string, { income: number; expense: number }> = {};
    prevTransactions.forEach((tx) => {
      const month = tx.transaction_date?.slice(0, 7) ?? '';
      if (!month) return;
      if (!prevByMonth[month]) prevByMonth[month] = { income: 0, expense: 0 };
      const amt = Number(tx.amount) || 0;
      if (tx.type === 'deposit') prevByMonth[month].income += amt;
      else if (tx.type === 'withdrawal') prevByMonth[month].expense += amt;
    });
    prevIncomeVsExpense = Object.entries(prevByMonth)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([month, v]) => ({ month: month.slice(5) + '/' + month.slice(2, 4), income: v.income, expense: v.expense }));
  }

  // Projections: next 3 months based on average monthly income/expense
  const avgIncome = incomeVsExpense.length > 0 ? incomeVsExpense.reduce((s, r) => s + r.income, 0) / incomeVsExpense.length : 0;
  const avgExpense = incomeVsExpense.length > 0 ? incomeVsExpense.reduce((s, r) => s + r.expense, 0) / incomeVsExpense.length : 0;
  const projections: ProjectionRow[] = [];
  const today = new Date();
  for (let i = 1; i <= 3; i++) {
    const d = new Date(today.getFullYear(), today.getMonth() + i, 1);
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const yy = String(d.getFullYear()).slice(2);
    projections.push({
      month: `${mm}/${yy}`,
      projectedIncome: Math.round(avgIncome),
      projectedExpense: Math.round(avgExpense),
    });
  }

  return {
    categoryData,
    incomeVsExpense,
    prevIncomeVsExpense,
    accounts: accList,
    projections,
  };
}

/** Fetch transactions for a specific budget category (for deep-dive) */
export async function loadCategoryTransactions(
  userId: string,
  categoryId: string,
  startDate: string,
  endDate: string
): Promise<{ date: string; amount: number; note: string | null; accountName: string }[]> {
  const { data } = await (supabase as any)
    .from('account_transactions')
    .select('transaction_date, amount, note, bank_account_id')
    .eq('user_id', userId)
    .eq('budget_category_id', categoryId)
    .eq('type', 'withdrawal')
    .gte('transaction_date', startDate)
    .lte('transaction_date', endDate)
    .order('transaction_date', { ascending: false });

  const rows = (data ?? []) as { transaction_date: string; amount: number; note: string | null; bank_account_id: string }[];
  const accIds = [...new Set(rows.map((r) => r.bank_account_id))];
  const { data: accs } = await (supabase as any).from('bank_accounts').select('id, name').in('id', accIds);
  const accMap = new Map((accs ?? []).map((a: { id: string; name: string }) => [a.id, a.name]));

  return rows.map((r) => ({
    date: r.transaction_date,
    amount: Number(r.amount) || 0,
    note: r.note,
    accountName: accMap.get(r.bank_account_id) ?? '',
  }));
}
