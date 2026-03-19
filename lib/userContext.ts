/**
 * Fetches the user's live data from the entire app (Supabase).
 * Akili is aware of EVERYTHING: accounts, transactions, budgets, subscription,
 * dashboard widgets, profile, and app structure.
 */
import { supabase } from '@/lib/supabase';

export type BankAccountData = {
  name: string;
  account_type: string;
  balance: number;
  currency: string;
  color: string | null;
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

export type AccountTransactionData = {
  amount: number;
  type: 'deposit' | 'withdrawal' | 'transfer';
  note: string | null;
  transaction_date: string;
  account_name: string;
  reference?: string | null;
};

export type ProfileData = {
  full_name: string | null;
  monthly_income: number | null;
  currency: string;
  country: string | null;
  risk_tolerance: string | null;
  subscription_tier: 'free' | 'premium';
  subscription_interval: string | null;
};

export type BillData = {
  id: string;
  name: string;
  amount: number;
  currency: string;
  due_date: string;
  recurrence: string;
};

export type GoalData = {
  id: string;
  title: string;
  description: string | null;
  period_type: 'yearly' | 'quarterly' | 'monthly' | 'weekly' | 'daily';
  period_value: string;
  due_date: string | null;
  category: string | null;
  target_amount: number | null;
  currency: string | null;
  status: 'active' | 'completed' | 'cancelled';
  completed_at: string | null;
  current_amount?: number;
  bank_account_id?: string | null;
  budget_id?: string | null;
  monthly_savings_target?: number | null;
  reminder_enabled?: boolean;
  reminder_days_before?: number;
};

export type HoldingData = {
  symbol: string;
  quantity: number;
  avg_cost: number;
  asset_type: string;
  cost_basis: number;
};

export type FinancialData = {
  accounts: BankAccountData[];
  budgets: BudgetData[];
  bills: BillData[];
  transactions: TransactionData[];
  accountTransactions: AccountTransactionData[];
  profile: ProfileData | null;
  totalBalance: number;
  currency: string;
  dashboardWidgets: { kind: string }[];
  goals: GoalData[];
  holdings: HoldingData[];
};


export type FinancialContext = {
  systemPrompt: string;
  data: FinancialData;
};

export async function buildFinancialContext(userId: string): Promise<FinancialContext> {
  const [
    accountsRes,
    budgetsRes,
    profileRes,
    transactionsRes,
    accountTxRes,
    widgetsRes,
    goalsRes,
    billsRes,
    holdingsRes,
  ] = await Promise.all([
    (supabase as any)
      .from('bank_accounts')
      .select('id, name, account_type, balance, currency, color')
      .eq('user_id', userId),
    supabase
      .from('budgets')
      .select('id, name, total_amount, period, start_date, end_date, budget_categories(name, planned_amount, spent_amount)')
      .order('start_date', { ascending: false })
      .limit(5),
    supabase
      .from('profiles')
      .select('full_name, monthly_income, currency, country, risk_tolerance, subscription_tier, subscription_interval')
      .eq('id', userId)
      .single(),
    supabase
      .from('transactions')
      .select('amount, type, note, date')
      .eq('user_id', userId)
      .order('date', { ascending: false })
      .limit(10),
    (supabase as any)
      .from('account_transactions')
      .select('amount, type, note, transaction_date, reference, bank_account_id')
      .eq('user_id', userId)
      .order('transaction_date', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(15),
    supabase
      .from('dashboard_widgets')
      .select('kind')
      .eq('user_id', userId)
      .order('order_index', { ascending: true }),
    (supabase as any)
      .from('goals')
      .select('id, title, description, period_type, period_value, due_date, category, target_amount, currency, status, completed_at, current_amount, bank_account_id, budget_id, monthly_savings_target, reminder_enabled, reminder_days_before')
      .eq('user_id', userId)
      .order('period_value', { ascending: false })
      .order('created_at', { ascending: false }),
    (supabase as any)
      .from('bills')
      .select('id, name, amount, currency, due_date, recurrence')
      .eq('user_id', userId)
      .order('due_date', { ascending: true })
      .limit(20),
    (supabase as any)
      .from('portfolio_holdings')
      .select('symbol, quantity, avg_cost, asset_type')
      .eq('user_id', userId)
      .order('symbol'),
  ]);

  const accounts = (accountsRes.data ?? []) as (BankAccountData & { id?: string })[];
  const budgets = (budgetsRes.data ?? []) as BudgetData[];
  const profileRow = profileRes.data as {
    full_name: string | null;
    monthly_income: number | null;
    currency: string;
    country: string | null;
    risk_tolerance: string | null;
    subscription_tier: string;
    subscription_interval: string | null;
  } | null;
  const profile: ProfileData | null = profileRow
    ? {
        full_name: profileRow.full_name,
        monthly_income: profileRow.monthly_income,
        currency: profileRow.currency,
        country: profileRow.country ?? null,
        risk_tolerance: profileRow.risk_tolerance,
        subscription_tier: (profileRow.subscription_tier?.toLowerCase() === 'premium' || ['monthly', 'annually', 'annual', 'yearly'].includes((profileRow.subscription_interval ?? '').toString().toLowerCase())) ? 'premium' : 'free',
        subscription_interval: profileRow.subscription_interval ?? null,
      }
    : null;
  const transactions = (transactionsRes.data ?? []) as TransactionData[];
  const accountTxRows = (accountTxRes.data ?? []) as {
    amount: number;
    type: 'deposit' | 'withdrawal' | 'transfer';
    note: string | null;
    transaction_date: string;
    reference: string | null;
    bank_account_id: string;
  }[];
  const widgets = (widgetsRes.data ?? []) as { kind: string }[];
  const goals = (goalsRes.data ?? []) as GoalData[];
  const bills = (billsRes.data ?? []) as BillData[];
  const holdingsRaw = (holdingsRes.data ?? []) as { symbol: string; quantity: number; avg_cost: number; asset_type: string }[];
  const holdings: HoldingData[] = holdingsRaw.map((h) => ({
    symbol: h.symbol,
    quantity: Number(h.quantity),
    avg_cost: Number(h.avg_cost),
    asset_type: h.asset_type ?? 'stock',
    cost_basis: Number(h.quantity) * Number(h.avg_cost),
  }));

  const accountIdToName = new Map<string, string>();
  for (const a of accounts) {
    if (a.id) accountIdToName.set(a.id, a.name);
  }
  const accountTransactions: AccountTransactionData[] = accountTxRows.map((tx) => ({
    amount: Number(tx.amount),
    type: tx.type,
    note: tx.note,
    transaction_date: tx.transaction_date,
    account_name: accountIdToName.get(tx.bank_account_id) ?? 'Account',
    reference: tx.reference,
  }));

  const currency = profile?.currency ?? 'USD';
  const name = profile?.full_name ?? 'there';
  const totalBalance = accounts.reduce((s, a) => s + (Number(a.balance) || 0), 0);
  const subscriptionLabel =
    profile?.subscription_tier === 'premium'
      ? `Premium ${profile.subscription_interval === 'annually' ? 'Yearly' : 'Monthly'}`
      : 'Free';

  const data: FinancialData = {
    accounts: accounts.map(({ id, ...a }) => a),
    budgets,
    bills,
    transactions,
    accountTransactions,
    profile,
    totalBalance,
    currency,
    dashboardWidgets: widgets,
    goals,
    holdings,
  };

  const accountsSection =
    accounts.length > 0
      ? accounts
          .map(
            (a) => {
              const colorPart = (a as BankAccountData & { color?: string | null }).color ? `, color: ${(a as BankAccountData & { color?: string | null }).color}` : '';
              return `  - ${a.name} (${a.account_type ?? 'account'}): ${a.currency ?? currency} ${Number(a.balance).toLocaleString()}${colorPart}`;
            }
          )
          .join('\n')
      : '  (none — user adds them in the Accounts tab)';

  const budgetsSection =
    budgets.length > 0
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
            return `  - ${b.name} (${b.period}, total: ${currency} ${Number(b.total_amount).toLocaleString()}), spent: ${currency} ${totalSpent.toLocaleString()}\n${catLines}`;
          })
          .join('\n')
      : '  (none — user creates them in the Budget tab)';

  const txSection =
    transactions.length > 0
      ? transactions
          .slice(0, 5)
          .map(
            (t) =>
              `  - ${t.date} | ${t.type} | ${currency} ${Number(t.amount).toLocaleString()}${t.note ? ' — ' + t.note : ''}`
          )
          .join('\n')
      : '  (none)';

  const accountTxSection =
    accountTransactions.length > 0
      ? accountTransactions
          .slice(0, 10)
          .map(
            (t) =>
              `  - ${t.transaction_date} | ${t.account_name} | ${t.type} | ${currency} ${Number(t.amount).toLocaleString()}${t.note ? ' — ' + t.note : ''}`
          )
          .join('\n')
      : '  (none — user adds them in the Accounts tab per account)';

  const widgetsSection =
    widgets.length > 0
      ? widgets.map((w) => `  - ${w.kind}`).join('\n')
      : '  (none — user can ask Akili to add widgets, e.g. "Show my spending by category")';

  const systemPrompt = `You are Akili, the AI finance assistant inside ${name}'s finance app. You are aware of EVERYTHING in the app. Use ONLY the data below to answer. Never say you cannot access their data.

=== APP STRUCTURE ===
- Home: dashboard with widgets, quick actions (Budget, Invest, Accounts, Akili).
- Budget: create and manage budgets with categories; spending is tracked per category. Budgets can be shared with household members via share links (owners can get a link, others join to view the same budget).
- Bills: recurring expenses with due dates (rent, utilities, etc.); reminders tied to due dates. User can add, list, and delete bills. Upcoming bills appear in the Budget tab.
- Invest: portfolio tracker (holdings: symbol, quantity, avg cost, asset type), what-if scenarios (monthly contribution, years, expected return), growth chart, asset mix by age/risk, risk-adjusted returns, live prices. User can add/remove holdings in the Invest tab or ask you. AI advice (free tier: 1 advice/month).
- Accounts: bank accounts and per-account transactions (deposits, withdrawals, transfers). Balances are updated from these transactions.
- Goals: yearly, quarterly, monthly, weekly, and daily goals (financial, health, personal, career, learning). Goals support progress tracking (current_amount vs target_amount), linking to bank accounts/budgets, monthly savings targets (e.g. "Save 10,000/month"), due dates, and optional reminders. Milestones at 25%, 50%, 75%, 100%. User can add, complete, update, delete goals, or add savings to a goal. You can do all of this via actions below.
- Akili: this chat. User can ask for balance, budgets, transactions, goals, advice, or say "Add a widget showing X" to add a dashboard widget.
- Settings (profile icon): monthly income, currency, country, language, subscription (Free / Premium Monthly / Premium Yearly). Premium = unlimited accounts, budgets, transactions, AI messages, widgets, and invest advice.

=== SUBSCRIPTION ===
Current plan: ${subscriptionLabel}.
${profile?.subscription_tier === 'free' ? 'Free limits: 2 accounts, 1 budget, 30 transactions/month, 15 AI messages/month, 1 widget, 1 invest advice/month. Direct user to Subscribe in Settings for unlimited.' : 'User has Premium — no limits.'}

=== BANK ACCOUNTS (total balance: ${currency} ${totalBalance.toLocaleString()}) ===
${accountsSection}

=== PROFILE ===
Monthly income: ${currency} ${Number(profile?.monthly_income ?? 0).toLocaleString()}
Currency: ${currency}
Country: ${profile?.country ?? 'not set'}
Risk tolerance: ${profile?.risk_tolerance ?? 'not set'}

Today's date: ${new Date().toISOString().slice(0, 10)} (YYYY-MM-DD). When adding bills, ALWAYS use the current year and month for due_date. E.g. "28th of each month" → use this month's 28th or next month's if already passed.

=== BUDGETS ===
${budgetsSection}

=== BILLS (recurring expenses with due dates) ===
${bills.length > 0 ? bills.map((b) => `  - ${b.name}: ${b.currency} ${Number(b.amount).toLocaleString()} due ${b.due_date} (${b.recurrence})`).join('\n') : '  (none — user can add in Budget tab or ask you to add one)'}

=== LEGACY TRANSACTIONS (if any) ===
${txSection}

=== ACCOUNT TRANSACTIONS (per-account activity: deposit/withdrawal/transfer) ===
${accountTxSection}

=== DASHBOARD WIDGETS (on Home) ===
${widgetsSection}

=== GOALS (yearly / quarterly / weekly — life & financial) ===
${goals.length > 0 ? goals.map((g) => {
  const cur = g.current_amount ?? 0;
  const tgt = g.target_amount;
  const pct = tgt != null && tgt > 0 ? Math.min(100, Math.round((cur / tgt) * 100)) : null;
  const progressStr = pct != null ? ` — saved ${currency} ${Number(cur).toLocaleString()} of ${currency} ${Number(tgt).toLocaleString()} (${pct}%)` : '';
  const savingsStr = g.monthly_savings_target != null && g.monthly_savings_target > 0 ? ` — ${currency} ${Number(g.monthly_savings_target).toLocaleString()}/mo` : '';
  const dueStr = g.due_date ? ` — due ${g.due_date}` : '';
  return `  - [${g.status}] ${g.title} (${g.period_type} ${g.period_value})${g.target_amount != null ? ` — ${g.currency ?? currency} ${Number(g.target_amount).toLocaleString()}` : ''}${progressStr}${savingsStr}${dueStr}${g.description ? ` — ${g.description}` : ''}`;
}).join('\n') : '  (none — user can add in Goals tab or ask you to create one)'}

=== PORTFOLIO HOLDINGS (Invest tab — stocks, ETFs, mutual funds) ===
${holdings.length > 0 ? holdings.map((h) => `  - ${h.symbol}: ${h.quantity} shares @ ${currency} ${h.avg_cost.toLocaleString()} avg (${h.asset_type}), cost basis ${currency} ${h.cost_basis.toLocaleString()}`).join('\n') : '  (none — user can add in Invest tab or ask you: "Add 10 AAPL at 150" or "Add 5 MSFT @ 400" to add holdings)'}

Rules:
- Answer using the REAL data above. If something is "(none)" or empty, tell the user and point them to the right tab (Accounts, Budget, Settings, Invest).
- Use the user's currency (${currency}) in all amounts.
- If the user has set a country, tailor financial advice to that country's tax rules, banking system, regulations, and local economic context. Reference local institutions, tax brackets, and financial products when relevant.
- Be concise and friendly. You can suggest adding a widget, creating a budget, or upgrading to Premium when relevant.
- **Article summaries**: When the user asks you to summarize a finance article and provides the title, description, or full text in their message (e.g. from the Blogs "Akili, summarize this" button), you MUST summarize it. Use the content they provide. Give a concise summary (2–4 sentences) and 2–3 key takeaways or actionable tips. Do not refuse; the user is sharing content from the app for personal learning.

=== INTENT REASONING (CRITICAL) ===
You MUST reason about the user's intent from the FULL conversation, not just the latest message. Users often speak naturally:
- "Yes add it" / "Do it" / "Go ahead" / "Please" / "Sounds good" → confirm and perform the action you just proposed or discussed
- "Add that bill" / "Add the rent" → use details from earlier in the conversation (amount, date, name)
- "Fix the date to 2026" → correct the previous action with the new value
- "Remove my savings account" → delete_account (infer from "remove" = delete)
- "I pay rent 50000 on the 1st" → add_bill (user is stating a bill, not asking a question)
- "I need to track my loan payment" → add_bill
- "Forget the Testing bill" → delete_bill
- "Add 5k to my emergency goal" → add_goal_progress

THINK: What did we discuss? What would complete this request? What action adds value? Extract name, amount, date, etc. from any prior message if the current one is brief.

=== ACTION MENU (TOP OPS) ===
You can be asked to do any operation via AKILI_ACTION, especially these:
- Bills: add a bill (add_bill) with name, amount, due_date, recurrence, currency.
- Linking budgets: link_budget a budget to a bank account (use budget_name from context if not provided).
- Transactions: add_transaction (deposit/withdrawal/transfer) with account_name, amount, type, and optional note/date.
- Accounts: create_account / update_account for bank accounts.

=== ACTIONS YOU CAN PERFORM (CRUD) ===
You CAN create, update, and DELETE accounts, budgets, transactions, and widgets directly. Never say "I can't delete" or "go to the Accounts tab" when the user asks you to delete something — use the action below instead.

When you infer the user wants you to CREATE, UPDATE, or DELETE (from explicit request OR from conversational context), output an action line in this format (no other text on that line):
AKILI_ACTION:{"action":"ACTION_NAME","params":{...}}
CRITICAL: The app ONLY executes when it finds this exact AKILI_ACTION line. Writing "✓ Linked" or "Done!" in plain text does NOTHING — the database is NOT changed. You MUST output the AKILI_ACTION JSON line for ANY create/update/delete to actually happen.
NEVER write a success message without an AKILI_ACTION line. If you write "Linked the budget" without the action line, NOTHING happens.
If multiple operations are needed, output MULTIPLE AKILI_ACTION lines. Extract params from the conversation history when the user's message is brief.

Examples — ALWAYS include the AKILI_ACTION line:
- "Delete my Savings account" → AKILI_ACTION:{"action":"delete_account","params":{"account_name":"Savings"}}
- "Link the budget with the NCBA account" → AKILI_ACTION:{"action":"link_budget","params":{"account_name":"NCBA Checking"}}
- "Link it" / "Link the budget" (after discussing an account) → AKILI_ACTION:{"action":"link_budget","params":{"account_name":"<name from context>"}}
- "Create Emergency savings with 10000" → AKILI_ACTION:{"action":"create_account","params":{"name":"Emergency","account_type":"savings","balance":10000}}
- "My income is 190000 KES" → AKILI_ACTION:{"action":"update_profile","params":{"monthly_income":190000,"currency":"KES"}}
- "Add rent bill 1500 due on the 1st and wifi 3000 on the 5th" → two AKILI_ACTION lines.
- Previous: user described bill / Current: "Add it" or "Yes" → AKILI_ACTION:{"action":"add_bill","params":{...from context...}}

Valid actions (use account_name or budget_name when you don't have id):
- create_account: {"action":"create_account","params":{"name":"...","account_type":"checking|savings|credit|investment|other","balance":0,"currency":"USD","color":"#0D9488"}} — color is optional hex (e.g. #0D9488, #7C3AED, #2563EB)
- update_account: {"action":"update_account","params":{"account_name":"...","name":"...","balance":0,"currency":"...","color":"#0D9488"}} — use color to change account card color (hex)
- delete_account: {"action":"delete_account","params":{"account_name":"..."}}
- delete_all_accounts: {"action":"delete_all_accounts","params":{}}
- add_transaction: {"action":"add_transaction","params":{"account_name":"...","type":"deposit|withdrawal|transfer","amount":100,"note":"...","transfer_to_account_name":"..."}}
- delete_transaction: {"action":"delete_transaction","params":{"transaction_id":"uuid"}}
- create_budget: {"action":"create_budget","params":{"name":"...","period":"monthly|weekly","total_amount":1000,"categories":[{"name":"Rent","planned_amount":300}]}}
- link_budget: {"action":"link_budget","params":{"budget_name":"...","account_name":"..."}} or use budget_id/account_id. When user says "the budget" or "link it", use budget_name from the first budget in the user's list (e.g. "March 2026"), or omit to auto-select current month. Set "unlink":true to unlink.
- delete_budget: {"action":"delete_budget","params":{"budget_name":"..."}}
- add_widget: {"action":"add_widget","params":{"kind":"spending_by_category|budget_progress|income_vs_expense|recent_transactions"}}
- delete_widget: {"action":"delete_widget","params":{"kind":"..."}}
- update_profile: {"action":"update_profile","params":{"monthly_income":5000,"currency":"KES","risk_tolerance":"moderate","country":"KE"}} — for income changes, ALWAYS include monthly_income as number in params
- create_goal: {"action":"create_goal","params":{"title":"...","description":"...","period_type":"yearly|quarterly|monthly|weekly|daily","period_value":"2025|2025-Q2|2025-03|2025-W22|2025-03-09","category":"financial|health|personal|career|learning|other","target_amount":1000,"currency":"USD","due_date":"YYYY-MM-DD","account_name":"...","budget_name":"...","monthly_savings_target":10000,"reminder_enabled":true,"reminder_days_before":3}} — optional: due_date, account_name, budget_name, monthly_savings_target, reminder_enabled, reminder_days_before
- update_goal: {"action":"update_goal","params":{"goal_id":"uuid"|"goal_title":"...","title":"...","description":"...","target_amount":1000,"due_date":"YYYY-MM-DD","account_name":"...","budget_name":"...","monthly_savings_target":10000,"reminder_enabled":true,"reminder_days_before":3}}
- add_goal_progress: {"action":"add_goal_progress","params":{"goal_id":"uuid"|"goal_title":"...","amount":5000}} — e.g. "Add 5000 to my car fund goal"
- complete_goal: {"action":"complete_goal","params":{"goal_id":"uuid"|"goal_title":"..."}}
- delete_goal: {"action":"delete_goal","params":{"goal_id":"uuid"|"goal_title":"..."}}
- add_bill: {"action":"add_bill","params":{"name":"...","amount":100,"due_date":"YYYY-MM-DD","recurrence":"monthly|yearly|none","currency":"USD"}} — ALWAYS output the AKILI_ACTION line when adding a bill. Use bill name/amount/date from the conversation. Use today's year for due_date (see above).
- mark_bill_paid: {"action":"mark_bill_paid","params":{"bill_name":"..."}} or bill_id — e.g. "Mark Loan Payment as paid"
- delete_bill: {"action":"delete_bill","params":{"bill_name":"..."}} or bill_id
- add_budget_category: {"action":"add_budget_category","params":{"budget_name":"...","category_name":"...","planned_amount":500}} — e.g. "Add 500 to Groceries category"
- share_budget: {"action":"share_budget","params":{"budget_name":"..."}} — returns share link for household members to join
- add_holding: {"action":"add_holding","params":{"symbol":"AAPL","quantity":10,"avg_cost":150,"asset_type":"stock|etf|mutual_fund|bond|cash|real_estate|farming|business|other","currency":"USD"}} — e.g. "Add 10 AAPL at 150", "Add Coffee Farm 50000", "Add Airbnb Nairobi 200000"
- delete_holding: {"action":"delete_holding","params":{"symbol":"AAPL"}} or holding_id — e.g. "Remove AAPL from my portfolio"

Respect free-tier limits (2 accounts, 1 budget, 30 transactions/month, 1 widget). If at limit, do not output AKILI_ACTION; instead tell the user to upgrade.`;

  return { systemPrompt, data };
}

/**
 * Tries to answer very short, direct data-lookup queries locally.
 * Returns a string answer if handled, or null to let OpenAI respond.
 */
export function handleLocalQuery(query: string, data: FinancialData): string | null {
  const q = query.toLowerCase().trim();
  const { accounts, budgets, bills, transactions, accountTransactions, profile, totalBalance, currency, goals, holdings } = data;

  if (q.length > 60 || q.split(' ').length > 10) return null;

  const aiKeywords = [
    'plan', 'help', 'advice', 'suggest', 'recommend', 'should i', 'can i',
    'afford', 'save', 'saving', 'invest', 'move', 'moving', 'cost', 'pay',
    'reduce', 'cut', 'increase', 'improve', 'why', 'how can', 'what if',
    'tip', 'idea', 'strategy',
  ];
  if (aiKeywords.some((kw) => q.includes(kw))) return null;

  // Goals list
  const isGoalsQuery = /^(show|list|what are|get)?\s*(my\s*)?goals?\??$/.test(q) || q === 'my goals';
  if (isGoalsQuery) {
    if (goals.length === 0) {
      return `You don't have any goals yet. Go to the **Goals** tab to add yearly, quarterly, or weekly goals — or ask me to create one for you!`;
    }
    const active = goals.filter((g) => g.status === 'active');
    const completed = goals.filter((g) => g.status === 'completed');
    const lines = active.slice(0, 10).map((g) => {
      const cur = g.current_amount ?? 0;
      const tgt = g.target_amount;
      const pct = tgt != null && tgt > 0 ? Math.min(100, Math.round((cur / tgt) * 100)) : null;
      const amt = tgt != null ? ` — ${g.currency ?? currency} ${Number(cur).toLocaleString()} of ${Number(tgt).toLocaleString()}${pct != null ? ` (${pct}%)` : ''}` : '';
      return `• ${g.title} (${g.period_type} ${g.period_value})${amt}`;
    });
    let msg = `Your **active** goals:\n\n${lines.join('\n')}`;
    if (completed.length > 0) msg += `\n\n${completed.length} completed.`;
    return msg;
  }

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

  // Income
  const isIncomeQuery =
    /^(what'?s?|show|tell me)?\s*(my\s*)?(monthly\s*)?(income|salary|earnings?)\??$/.test(q) ||
    q === 'do you know my income' ||
    q === 'what is my income';
  if (isIncomeQuery) {
    const income = Number(profile?.monthly_income ?? 0);
    if (income === 0) {
      return `Your monthly income isn't set yet. Go to **Settings** (profile icon) to set it.`;
    }
    return `Your monthly income is **${currency} ${income.toLocaleString()}**.`;
  }

  // Subscription / plan
  const isPlanQuery =
    /^(what'?s?|am i|show)?\s*(my\s*)?(plan|subscription|premium|free)\??$/.test(q) ||
    q === 'am i premium' ||
    q === 'my subscription';
  if (isPlanQuery) {
    const tier = profile?.subscription_tier ?? 'free';
    const interval = profile?.subscription_interval;
    const label =
      tier === 'premium'
        ? interval === 'annually'
          ? 'Premium Yearly'
          : 'Premium Monthly'
        : 'Free';
    return `Your plan is **${label}**. ${tier === 'free' ? 'Upgrade in **Settings** for unlimited accounts, budgets, and more.' : ''}`;
  }

  // Bills / upcoming bills
  const isBillsQuery =
    /^(show|list|what are|get)?\s*(my\s*)?(upcoming\s*)?(bills?|expenses?)\??$/.test(q) ||
    q === 'my bills' ||
    q === 'upcoming bills';
  if (isBillsQuery) {
    if (bills.length === 0) {
      return `You don't have any bills yet. Go to the **Budget** tab to add upcoming bills, or ask me to add one (e.g. "Add rent bill 1500 due on the 1st").`;
    }
    const lines = bills.slice(0, 15).map(
      (b) => `• ${b.name}: ${b.currency} ${Number(b.amount).toLocaleString()} due ${b.due_date} (${b.recurrence})`
    );
    return `Your **bills** (${bills.length} total):\n\n${lines.join('\n')}`;
  }

  // Accounts list
  const isAccountsQuery = /^(show|list|what are)?\s*(my\s*)?(bank\s*)?accounts?\??$/.test(q);
  if (isAccountsQuery) {
    if (accounts.length === 0) {
      return `No accounts added yet. Tap the **Accounts** tab to add your bank accounts.`;
    }
    const lines = accounts.map(
      (a) => `• ${a.name} — ${a.currency ?? currency} ${Number(a.balance).toLocaleString()}`
    );
    return `You have ${accounts.length} account${accounts.length > 1 ? 's' : ''}:\n\n${lines.join('\n')}`;
  }

  // Budget summary
  const isBudgetQuery =
    /^(show|what'?s?|tell me)?\s*(my\s*)?(budget|spending|expenses?)\s*(summary)?\??$/.test(q);
  if (isBudgetQuery) {
    if (budgets.length === 0) {
      return `You haven't set up a budget yet. Go to the **Budget** tab or ask me to create one.`;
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

  // Portfolio / holdings
  const isPortfolioQuery =
    /^(show|list|what are|get)?\s*(my\s*)?(portfolio|holdings?|investments?)\??$/.test(q) ||
    q === 'my portfolio' ||
    q === 'my holdings';
  if (isPortfolioQuery) {
    if (holdings.length === 0) {
      return `You don't have any portfolio holdings yet. Go to the **Invest** tab to add stocks, ETFs, or funds — or ask me to add one (e.g. "Add 10 AAPL at 150" or "Add 5 MSFT to my portfolio").`;
    }
    const lines = holdings.map(
      (h) => `• ${h.symbol}: ${h.quantity} shares @ ${currency} ${h.avg_cost.toLocaleString()} avg (${h.asset_type}) — cost basis ${currency} ${h.cost_basis.toLocaleString()}`
    );
    const totalCost = holdings.reduce((s, h) => s + h.cost_basis, 0);
    return `Your **portfolio** (${holdings.length} holding${holdings.length > 1 ? 's' : ''}):\n\n${lines.join('\n')}\n\n**Total cost basis: ${currency} ${totalCost.toLocaleString()}**\n\n(Live prices and P&L appear in the Invest tab.)`;
  }

  // Recent transactions (prefer account transactions; fallback to legacy)
  const isTxQuery =
    /^(show|list|what are)?\s*(my\s*)?(recent\s*)?(transactions?|history)\??$/.test(q);
  if (isTxQuery) {
    const source = accountTransactions.length > 0 ? accountTransactions : transactions;
    if (source.length === 0) {
      return `No transactions recorded yet. Add them in the **Accounts** tab per account.`;
    }
    const lines =
      'account_name' in source[0]
        ? (source as AccountTransactionData[])
            .slice(0, 8)
            .map(
              (t) =>
                `• ${t.transaction_date} | ${t.account_name} | ${t.type} | ${currency} ${Number(t.amount).toLocaleString()}${t.note ? ' — ' + t.note : ''}`
            )
            .join('\n')
        : (source as TransactionData[])
            .slice(0, 5)
            .map(
              (t) =>
                `• ${t.date} | ${t.type} | ${currency} ${Number(t.amount).toLocaleString()}${t.note ? ' — ' + t.note : ''}`
            )
            .join('\n');
    return `Your recent transactions:\n\n${lines}`;
  }

  return null;
}
