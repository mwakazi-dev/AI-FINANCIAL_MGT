-- Tie a budget to an optional bank account (e.g. "this budget is for my NCBA account")
alter table public.budgets
  add column if not exists bank_account_id uuid references public.bank_accounts (id) on delete set null;

create index if not exists idx_budgets_bank_account_id on public.budgets (bank_account_id);

comment on column public.budgets.bank_account_id is 'Optional linked bank account for this budget';
