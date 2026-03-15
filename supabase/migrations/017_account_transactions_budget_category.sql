-- Link account_transactions (withdrawals) to budget categories for expense tracking
-- When user records a withdrawal and assigns a budget category, spent_amount is updated.
alter table public.account_transactions
  add column if not exists budget_category_id uuid references public.budget_categories (id) on delete set null;

create index if not exists idx_account_transactions_budget_category
  on public.account_transactions (budget_category_id);

comment on column public.account_transactions.budget_category_id is 'Optional: links withdrawal to a budget category; updates category spent_amount and enables monthly savings view.';
