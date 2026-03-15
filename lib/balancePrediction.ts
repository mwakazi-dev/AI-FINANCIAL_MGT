/**
 * Balance predictions: project expected balance N days in the future
 * using recurring transactions and bills.
 */
import { supabase } from '@/lib/supabase';
import type { RecurringTransaction } from '@/lib/recurringTransactions';

type BillRow = { name: string; amount: number; currency: string; due_date: string; recurrence: string };

export type BalanceProjection = {
  date: string;
  balance: number;
  deposits: number;
  withdrawals: number;
  note?: string;
};

/** Project balance for an account over the next N days */
export async function projectBalance(
  userId: string,
  bankAccountId: string,
  currentBalance: number,
  currency: string,
  daysAhead: number
): Promise<BalanceProjection[]> {
  const start = new Date();
  const projections: BalanceProjection[] = [];
  let runningBalance = currentBalance;
  let totalDeposits = 0;
  let totalWithdrawals = 0;

  // Fetch recurring transactions for this account
  const { data: recurring } = await (supabase as any)
    .from('recurring_transactions')
    .select('*')
    .eq('user_id', userId)
    .eq('bank_account_id', bankAccountId)
    .lte('next_due_date', new Date(start.getTime() + daysAhead * 24 * 60 * 60 * 1000).toISOString().slice(0, 10));
  const recurringList = (recurring ?? []) as RecurringTransaction[];

  // Fetch bills (no bank_account_id - assume user pays from this account)
  const { data: bills } = await (supabase as any)
    .from('bills')
    .select('name, amount, currency, due_date, recurrence')
    .eq('user_id', userId)
    .lte('due_date', new Date(start.getTime() + daysAhead * 24 * 60 * 60 * 1000).toISOString().slice(0, 10))
    .order('due_date');
  const billsList = (bills ?? []) as BillRow[];

  // Build schedule of dated amounts
  const schedule = new Map<string, { deposit: number; withdrawal: number; note: string }>();
  for (const r of recurringList) {
    let d = new Date(r.next_due_date);
    while (d <= new Date(start.getTime() + daysAhead * 24 * 60 * 60 * 1000)) {
      const key = d.toISOString().slice(0, 10);
      const entry = schedule.get(key) ?? { deposit: 0, withdrawal: 0, note: '' };
      if (r.type === 'deposit') {
        entry.deposit += r.amount;
        entry.note = (entry.note ? entry.note + '; ' : '') + (r.note ?? 'Recurring');
      } else {
        entry.withdrawal += r.amount;
        entry.note = (entry.note ? entry.note + '; ' : '') + (r.note ?? 'Recurring');
      }
      schedule.set(key, entry);
      if (r.recurrence === 'weekly') d.setDate(d.getDate() + 7);
      else if (r.recurrence === 'monthly') d.setMonth(d.getMonth() + 1);
      else d.setFullYear(d.getFullYear() + 1);
    }
  }
  for (const b of billsList) {
    if (b.recurrence !== 'monthly' && b.recurrence !== 'yearly') continue;
    let d = new Date(b.due_date);
    while (d <= new Date(start.getTime() + daysAhead * 24 * 60 * 60 * 1000)) {
      if (d >= start) {
        const key = d.toISOString().slice(0, 10);
        const entry = schedule.get(key) ?? { deposit: 0, withdrawal: 0, note: '' };
        entry.withdrawal += b.amount;
        entry.note = (entry.note ? entry.note + '; ' : '') + b.name;
        schedule.set(key, entry);
      }
      if (b.recurrence === 'monthly') d.setMonth(d.getMonth() + 1);
      else d.setFullYear(d.getFullYear() + 1);
    }
  }

  // Build day-by-day projection
  for (let i = 0; i <= daysAhead; i++) {
    const d = new Date(start);
    d.setDate(d.getDate() + i);
    const key = d.toISOString().slice(0, 10);
    const entry = schedule.get(key) ?? { deposit: 0, withdrawal: 0, note: '' };
    runningBalance += entry.deposit - entry.withdrawal;
    totalDeposits += entry.deposit;
    totalWithdrawals += entry.withdrawal;
    projections.push({
      date: key,
      balance: runningBalance,
      deposits: totalDeposits,
      withdrawals: totalWithdrawals,
      note: entry.note || undefined,
    });
  }
  return projections;
}

/** Single-point prediction: balance in N days */
export async function getExpectedBalanceInDays(
  userId: string,
  bankAccountId: string,
  currentBalance: number,
  days: number
): Promise<{ balance: number; deposits: number; withdrawals: number }> {
  const proj = await projectBalance(userId, bankAccountId, currentBalance, 'USD', days);
  const last = proj[proj.length - 1];
  if (!last) return { balance: currentBalance, deposits: 0, withdrawals: 0 };
  return {
    balance: last.balance,
    deposits: last.deposits,
    withdrawals: last.withdrawals,
  };
}
