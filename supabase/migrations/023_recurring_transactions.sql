-- Recurring transactions (subscriptions, rent) with auto-suggestions
create table if not exists public.recurring_transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  bank_account_id uuid not null references public.bank_accounts (id) on delete cascade,
  type text not null check (type in ('deposit', 'withdrawal', 'transfer')),
  amount numeric(14,2) not null check (amount > 0),
  note text,
  reference text,
  recurrence text not null default 'monthly' check (recurrence in ('weekly', 'monthly', 'yearly')),
  day_of_month int check (day_of_month >= 1 and day_of_month <= 31),
  day_of_week int check (day_of_week >= 0 and day_of_week <= 6),
  next_due_date date not null,
  transfer_to_account_id uuid references public.bank_accounts (id) on delete set null,
  budget_category_id uuid references public.budget_categories (id) on delete set null,
  is_auto_applied boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_recurring_tx_user on public.recurring_transactions (user_id);
create index if not exists idx_recurring_tx_account on public.recurring_transactions (bank_account_id);
create index if not exists idx_recurring_tx_next_due on public.recurring_transactions (next_due_date);

alter table public.recurring_transactions enable row level security;

drop policy if exists "recurring_tx_select" on public.recurring_transactions;
create policy "recurring_tx_select" on public.recurring_transactions for select using (auth.uid() = user_id);

drop policy if exists "recurring_tx_insert" on public.recurring_transactions;
create policy "recurring_tx_insert" on public.recurring_transactions for insert with check (auth.uid() = user_id);

drop policy if exists "recurring_tx_update" on public.recurring_transactions;
create policy "recurring_tx_update" on public.recurring_transactions for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "recurring_tx_delete" on public.recurring_transactions;
create policy "recurring_tx_delete" on public.recurring_transactions for delete using (auth.uid() = user_id);

drop trigger if exists recurring_transactions_updated_at on public.recurring_transactions;
create trigger recurring_transactions_updated_at before update on public.recurring_transactions
  for each row execute function public.set_updated_at();
