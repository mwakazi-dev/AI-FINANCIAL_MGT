/**
 * Fetches the user's live financial data from Supabase.
 * Provides:
 *  1. A system prompt string for OpenAI calls.
 *  2. A handleLocalQuery() that answers common questions instantly
 *     from real data — no API key required.
 */
import { supabase } from '@/lib/supabase';

export type BankAccountData = {
  name: string;
  account_type: string;
  balance: number;
  currency: string;
};

export type BudgetData = {
  name: string;
  total_amount: number;
  period: string;
  budget_categories: { name: string; planned_amount: number; spent_amount: number }[];
};

export type TransactionData = {
  amount: number;
  type: string;
  note: string | null;
  date: string;
};

export type ProfileData = {
  full_name: string | null;
  monthly_income: number | null;
  currency: string;
  risk_tolerance: string | null;
};

export type FinancialData = {
  accounts: BankAccountData[];
  budgets: BudgetData[];
  transactions: TransactionData[];
  profile: ProfileData | null;
  totalBalance: number;
  currency: string;
};

export type FinancialContext = {
  systemPrompt: string;
  data: FinancialData;
};

export async function buildFinancialContext(userId: string): Promise<FinancialContext> {
  const [accountsRes, budgetsRes, profileRes, transactionsRes] = await Promise.all([
    (supabase as any)
      .from('bank_accounts')
      .select('name, account_type, balance, currency')
      .eq('user_id', userId),
    supabase
      .from('budgets')
      .select('name, total_amount, period, budget_categories(name, planned_amount, spent_amount)')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(3),
    supabase
      .from('profiles')
      .select('full_name, monthly_income, currency, risk_tolerance')
      .eq('id', userId)
      .single(),
    supabase
      .from('transactions')
      .select('amount, type, note, date')
      .eq('user_id', userId)
      .order('date', { ascending: false })
      .limit(10),
  ]);

  const accounts = (accountsRes.data ?? []) as BankAccountData[];
  const budgets = (budgetsRes.data ?? []) as BudgetData[];
  const profile = (profileRes.data ?? null) as ProfileData | null;
  const transactions = (transactionsRes.data ?? []) as TransactionData[];

  const currency = profile?.currency ?? 'USD';
  const name = profile?.full_name ?? 'there';
  const totalBalance = accounts.reduce((s, a) => s + (Number(a.balance) || 0), 0);

  const data: FinancialData = { accounts, budgets, transactions, profile, totalBalance, currency };

  const accountsSection = accounts.length
    ? accounts
        .map(
          (a) =>
            `  - ${a.name} (${a.account_type ?? 'account'}): ${a.currency ?? currency} ${Number(a.balance).toLocaleString()}`
        )
        .join('\n')
    : '  (no bank accounts added yet — the user can add them in the Accounts tab)';

  const budgetsSection = budgets.length
    ? budgets
        .map((b) => {
          const cats = b.budget_categories ?? [];
          const totalSpent = cats.reduce(
            (s: number, c: { spent_amount: number }) => s + (Number(c.spent_amount) || 0),
            0
          );
          const catLines = cats
            .map(
              (c: { name: string; planned_amount: number; spent_amount: number }) =>
                `    • ${c.name}: ${currency} ${Number(c.spent_amount).toLocaleString()} / ${Number(c.planned_amount).toLocaleString()} planned`
            )
            .join('\n');
          return `  - ${b.name} (${b.period}, total: ${currency} ${Number(b.total_amount).toLocaleString()}), spent so far: ${currency} ${totalSpent.toLocaleString()}\n${catLines}`;
        })
        .join('\n')
    : '  (no budgets set up yet)';

  const txSection = transactions.length
    ? transactions
        .slice(0, 5)
        .map(
          (t) =>
            `  - ${t.date} | ${t.type} | ${currency} ${Number(t.amount).toLocaleString()}${t.note ? ' — ' + t.note : ''}`
        )
        .join('\n')
    : '  (no transactions recorded yet)';

  const systemPrompt = `You are a personal AI finance assistant inside ${name}'s finance app. You have DIRECT ACCESS to their live financial data shown below. NEVER say you cannot access their data — use the numbers below to answer.

BANK ACCOUNTS (total: ${currency} ${totalBalance.toLocaleString()}):
${accountsSection}

MONTHLY INCOME: ${currency} ${Number(profile?.monthly_income ?? 0).toLocaleString()}
RISK TOLERANCE: ${profile?.risk_tolerance ?? 'not set'}

BUDGETS:
${budgetsSection}

RECENT TRANSACTIONS:
${txSection}

Rules:
- Answer questions using the REAL NUMBERS above.
- If accounts/budgets/transactions show "(none)" or zero, tell the user they haven't added them yet and direct them to the right tab.
- Be concise and friendly. Use the user's currency (${currency}).`;

  return { systemPrompt, data };
}

/**
 * Tries to answer common financial queries locally using real data.
 * Returns a string answer if handled, or null to fall through to AI.
 */
export function handleLocalQuery(query: string, data: FinancialData): string | null {
  const q = query.toLowerCase().trim();
  const { accounts, budgets, transactions, profile, totalBalance, currency } = data;

  // Balance / account questions
  if (
    (q.includes('balance') || q.includes('how much') || q.includes('money')) &&
    !q.includes('budget')
  ) {
    if (accounts.length === 0) {
      return `You haven't added any bank accounts yet. Go to the **Accounts** tab to add them and I'll be able to show your balance here.`;
    }
    const lines = accounts.map(
      (a) =>
        `• ${a.name} (${a.account_type ?? 'account'}): ${a.currency ?? currency} ${Number(a.balance).toLocaleString()}`
    );
    return `Your current balances:\n\n${lines.join('\n')}\n\n**Total: ${currency} ${totalBalance.toLocaleString()}**`;
  }

  // Account list
  if (q.includes('account') && (q.includes('list') || q.includes('show') || q.includes('my'))) {
    if (accounts.length === 0) {
      return `No accounts added yet. Tap the **Accounts** tab to add your bank accounts.`;
    }
    const lines = accounts.map(
      (a) => `• ${a.name} — ${a.currency ?? currency} ${Number(a.balance).toLocaleString()}`
    );
    return `You have ${accounts.length} account${accounts.length > 1 ? 's' : ''}:\n\n${lines.join('\n')}`;
  }

  // Spending / budget summary
  if (q.includes('spending') || q.includes('spent') || q.includes('budget')) {
    if (budgets.length === 0) {
      return `You haven't set up a budget yet. Go to the **Budget** tab to create one.`;
    }
    const b = budgets[0];
    const cats = b.budget_categories ?? [];
    const totalSpent = cats.reduce(
      (s: number, c: { spent_amount: number }) => s + (Number(c.spent_amount) || 0),
      0
    );
    const remaining = Number(b.total_amount) - totalSpent;
    const lines = cats
      .map(
        (c: { name: string; planned_amount: number; spent_amount: number }) =>
          `• ${c.name}: ${currency} ${Number(c.spent_amount).toLocaleString()} / ${Number(c.planned_amount).toLocaleString()}`
      )
      .join('\n');
    return `**${b.name}** (${b.period})\nTotal budget: ${currency} ${Number(b.total_amount).toLocaleString()}\nSpent: ${currency} ${totalSpent.toLocaleString()}\nRemaining: ${currency} ${remaining.toLocaleString()}\n\n${lines}`;
  }

  // Income
  if (q.includes('income') || q.includes('earn') || q.includes('salary')) {
    const income = Number(profile?.monthly_income ?? 0);
    if (income === 0) {
      return `Your monthly income isn't set yet. Go to **Settings** (top right on Home) to update your profile.`;
    }
    return `Your monthly income is **${currency} ${income.toLocaleString()}**.`;
  }

  // Recent transactions
  if (q.includes('transaction') || q.includes('recent') || q.includes('history')) {
    if (transactions.length === 0) {
      return `No transactions recorded yet. They'll appear here once you have activity.`;
    }
    const lines = transactions
      .slice(0, 5)
      .map(
        (t) =>
          `• ${t.date} | ${t.type} | ${currency} ${Number(t.amount).toLocaleString()}${t.note ? ' — ' + t.note : ''}`
      )
      .join('\n');
    return `Your recent transactions:\n\n${lines}`;
  }

  return null; // not handled locally — let AI respond
}
