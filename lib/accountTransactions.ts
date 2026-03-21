/**
 * Account-level transactions: deposit, withdrawal, transfer.
 * Keeps app account balances in sync with real-world activity (reference, M-Pesa, etc.).
 */
import { supabase } from '@/lib/supabase';
import type { AccountTransaction } from '@/types/database';
import { normalizeTransactionRef } from '@/lib/transactionRefs';

export type TransactionType = 'deposit' | 'withdrawal' | 'transfer';

export interface AddTransactionInput {
  bank_account_id: string;
  type: TransactionType;
  amount: number;
  reference?: string | null;
  note?: string | null;
  transaction_date?: string;
  transfer_to_account_id?: string | null;
  budget_category_id?: string | null;
}

/** All transactions where this account is the source (deposit/withdrawal/transfer out) */
export async function fetchTransactionsForAccount(
  accountId: string
): Promise<AccountTransaction[]> {
  const { data, error } = await (supabase
    .from('account_transactions') as any)
    .select('*')
    .eq('bank_account_id', accountId)
    .order('transaction_date', { ascending: false })
    .order('created_at', { ascending: false });
  if (error) return [];
  return (data ?? []) as AccountTransaction[];
}

/** All transactions that involve this account (as source or transfer destination) */
/** Normalized reference keys already saved on this account (for import dedupe). */
export async function fetchReferenceKeysForAccount(accountId: string): Promise<Set<string>> {
  const { data, error } = await (supabase
    .from('account_transactions') as any)
    .select('reference')
    .eq('bank_account_id', accountId)
    .not('reference', 'is', null);
  if (error || !data) return new Set();
  const set = new Set<string>();
  for (const row of data as { reference: string }[]) {
    const k = normalizeTransactionRef(row.reference);
    if (k) set.add(k);
  }
  return set;
}

export async function fetchAllActivityForAccount(
  accountId: string
): Promise<AccountTransaction[]> {
  const { data, error } = await (supabase
    .from('account_transactions') as any)
    .select('*')
    .or(`bank_account_id.eq.${accountId},transfer_to_account_id.eq.${accountId}`)
    .order('transaction_date', { ascending: false })
    .order('created_at', { ascending: false });
  if (error) return [];
  return (data ?? []) as AccountTransaction[];
}

export async function addAccountTransaction(
  userId: string,
  input: AddTransactionInput
): Promise<{ success: boolean; id?: string; error?: string }> {
  const {
    bank_account_id,
    type,
    amount,
    reference,
    note,
    transaction_date,
    transfer_to_account_id,
    budget_category_id,
  } = input;

  if (amount <= 0) return { success: false, error: 'Amount must be positive' };
  if (type === 'transfer' && !transfer_to_account_id)
    return { success: false, error: 'Transfer requires a target account' };
  if (type === 'transfer' && transfer_to_account_id === bank_account_id)
    return { success: false, error: 'Cannot transfer to the same account' };

  const { data: row, error: insertError } = await (supabase
    .from('account_transactions') as any)
    .insert({
      user_id: userId,
      bank_account_id,
      type,
      amount,
      reference: reference ?? null,
      note: note ?? null,
      transaction_date: transaction_date ?? new Date().toISOString().slice(0, 10),
      transfer_to_account_id: type === 'transfer' ? transfer_to_account_id : null,
      budget_category_id: budget_category_id ?? null,
    })
    .select('id')
    .single();

  if (insertError) return { success: false, error: insertError.message };
  const id = (row as { id: string } | null)?.id;
  if (!id) return { success: false, error: 'Insert failed' };

  // Update balance(s)
  if (type === 'deposit') {
    const { data: acc } = await supabase.from('bank_accounts').select('balance').eq('id', bank_account_id).single();
    const current = (acc as { balance: number } | null)?.balance ?? 0;
    await (supabase.from('bank_accounts') as any).update({ balance: current + amount }).eq('id', bank_account_id);
  } else if (type === 'withdrawal') {
    const { data: acc } = await supabase.from('bank_accounts').select('balance').eq('id', bank_account_id).single();
    const current = (acc as { balance: number } | null)?.balance ?? 0;
    await (supabase.from('bank_accounts') as any).update({ balance: Math.max(0, current - amount) }).eq('id', bank_account_id);
    // If linked to budget category, increment spent_amount
    if (budget_category_id) {
      const { data: cat } = await supabase.from('budget_categories').select('spent_amount').eq('id', budget_category_id).single();
      const currentSpent = (cat as { spent_amount: number } | null)?.spent_amount ?? 0;
      await (supabase.from('budget_categories') as any).update({ spent_amount: currentSpent + amount }).eq('id', budget_category_id);
    }
  } else if (type === 'transfer' && transfer_to_account_id) {
    const { data: src } = await supabase.from('bank_accounts').select('balance').eq('id', bank_account_id).single();
    const { data: dst } = await supabase.from('bank_accounts').select('balance').eq('id', transfer_to_account_id).single();
    const srcBalance = (src as { balance: number } | null)?.balance ?? 0;
    const dstBalance = (dst as { balance: number } | null)?.balance ?? 0;
    await (supabase.from('bank_accounts') as any).update({ balance: Math.max(0, srcBalance - amount) }).eq('id', bank_account_id);
    await (supabase.from('bank_accounts') as any).update({ balance: dstBalance + amount }).eq('id', transfer_to_account_id);
  }

  return { success: true, id };
}

export async function deleteAccountTransaction(
  userId: string,
  transactionId: string
): Promise<{ success: boolean; error?: string }> {
  const { data: tx, error: fetchErr } = await (supabase
    .from('account_transactions') as any)
    .select('*')
    .eq('id', transactionId)
    .eq('user_id', userId)
    .single();

  if (fetchErr || !tx) return { success: false, error: 'Transaction not found' };
  const t = tx as AccountTransaction;

  // Reverse balance changes
  if (t.type === 'deposit') {
    const { data: acc } = await supabase.from('bank_accounts').select('balance').eq('id', t.bank_account_id).single();
    const current = (acc as { balance: number } | null)?.balance ?? 0;
    await (supabase.from('bank_accounts') as any).update({ balance: Math.max(0, current - t.amount) }).eq('id', t.bank_account_id);
  } else if (t.type === 'withdrawal') {
    const { data: acc } = await supabase.from('bank_accounts').select('balance').eq('id', t.bank_account_id).single();
    const current = (acc as { balance: number } | null)?.balance ?? 0;
    await (supabase.from('bank_accounts') as any).update({ balance: current + t.amount }).eq('id', t.bank_account_id);
    // If linked to budget category, decrement spent_amount
    const catId = (t as { budget_category_id?: string | null }).budget_category_id;
    if (catId) {
      const { data: cat } = await supabase.from('budget_categories').select('spent_amount').eq('id', catId).single();
      const currentSpent = (cat as { spent_amount: number } | null)?.spent_amount ?? 0;
      const newSpent = Math.max(0, currentSpent - t.amount);
      await (supabase.from('budget_categories') as any).update({ spent_amount: newSpent }).eq('id', catId);
    }
  } else if (t.type === 'transfer' && t.transfer_to_account_id) {
    const { data: src } = await supabase.from('bank_accounts').select('balance').eq('id', t.bank_account_id).single();
    const { data: dst } = await supabase.from('bank_accounts').select('balance').eq('id', t.transfer_to_account_id).single();
    const srcBalance = (src as { balance: number } | null)?.balance ?? 0;
    const dstBalance = (dst as { balance: number } | null)?.balance ?? 0;
    await (supabase.from('bank_accounts') as any).update({ balance: srcBalance + t.amount }).eq('id', t.bank_account_id);
    await (supabase.from('bank_accounts') as any).update({ balance: Math.max(0, dstBalance - t.amount) }).eq('id', t.transfer_to_account_id);
  }

  const { error: delErr } = await supabase.from('account_transactions').delete().eq('id', transactionId).eq('user_id', userId);
  if (delErr) return { success: false, error: delErr.message };
  return { success: true };
}
