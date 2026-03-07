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
 * Tries to answer very short, direct data-lookup queries locally.
 * Returns a string answer if handled, or null to let OpenAI respond.
 *
 * Rules:
 * - Only fires for short messages (≤ 60 chars) that are clearly a direct lookup.
 * - Any planning, advice, comparison, or multi-sentence question always goes to AI.
 */
export function handleLocalQuery(query: string, data: FinancialData): string | null {
  const q = query.toLowerCase().trim();
  const { accounts, budgets, transactions, profile, totalBalance, currency } = data;

  // Never intercept long / complex / conversational messages — let AI handle them
  if (q.length > 60 || q.split(' ').length > 10) return null;

  // Words that indicate advice, planning or analysis — always defer to AI
  const aiKeywords = [
    'plan', 'help', 'advice', 'suggest', 'recommend', 'should i', 'can i',
    'afford', 'save', 'saving', 'invest', 'move', 'moving', 'cost', 'pay',
    'reduce', 'cut', 'increase', 'improve', 'why', 'how can', 'what if',
    'tip', 'idea', 'strategy', 'goal',
  ];
  if (aiKeywords.some((kw) => q.includes(kw))) return null;

  // --- Direct data lookups only below this line ---

  // Balance
  const isBalanceQuery =
    /^(what'?s?|show|tell me|check|get)?\s*(my\s*)?(total\s*)?(balance|balances)\??$/.test(q) ||
    q === "what's my balance" ||
    q === 'what is my balance' ||
    q === 'my balance';
  if (isBalanceQuery) {
    if (accounts.length === 0) {
      return `You haven't added any bank accounts yet. Go to the **Accounts** tab to add them.`;
    }
    const lines = accounts.map(
      (a) => `• ${a.name} (${a.account_type ?? 'account'}): ${a.currency ?? currency} ${Number(a.balance).toLocaleString()}`
    );
    return `Your current balances:\n\n${lines.join('\n')}\n\n**Total: ${currency} ${totalBalance.toLocaleString()}**`;
  }

  // Income / salary — only direct short query
  const isIncomeQuery =
    /^(what'?s?|show|tell me)?\s*(my\s*)?(monthly\s*)?(income|salary|earnings?)\??$/.test(q) ||
    q === 'do you know my income' ||
    q === 'what is my income';
  if (isIncomeQuery) {
    const income = Number(profile?.monthly_income ?? 0);
    if (income === 0) {
      return `Your monthly income isn't set yet. Go to **Settings** (top right on Home) to set it.`;
    }
    return `Your monthly income is **${currency} ${income.toLocaleString()}**.`;
  }

  // Account list — only direct short query
  const isAccountsQuery =
    /^(show|list|what are)?\s*(my\s*)?(bank\s*)?accounts?\??$/.test(q);
  if (isAccountsQuery) {
    if (accounts.length === 0) {
      return `No accounts added yet. Tap the **Accounts** tab to add your bank accounts.`;
    }
    const lines = accounts.map(
      (a) => `• ${a.name} — ${a.currency ?? currency} ${Number(a.balance).toLocaleString()}`
    );
    return `You have ${accounts.length} account${accounts.length > 1 ? 's' : ''}:\n\n${lines.join('\n')}`;
  }

  // Budget / spending summary — only direct short query
  const isBudgetQuery =
    /^(show|what'?s?|tell me)?\s*(my\s*)?(budget|spending|expenses?)\s*(summary)?\??$/.test(q);
  if (isBudgetQuery) {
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
    return `**${b.name}** (${b.period})\nTotal: ${currency} ${Number(b.total_amount).toLocaleString()} | Spent: ${currency} ${totalSpent.toLocaleString()} | Remaining: ${currency} ${remaining.toLocaleString()}\n\n${lines}`;
  }

  // Recent transactions — only direct short query
  const isTxQuery =
    /^(show|list|what are)?\s*(my\s*)?(recent\s*)?(transactions?|history)\??$/.test(q);
  if (isTxQuery) {
    if (transactions.length === 0) {
      return `No transactions recorded yet.`;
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

  return null; // fall through to OpenAI
}
