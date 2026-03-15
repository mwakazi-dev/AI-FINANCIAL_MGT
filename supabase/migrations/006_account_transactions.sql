-- Account-level transactions: deposit, withdrawal, transfer
-- Sync app account balances with real-world activity (e.g. reference, cheque, M-Pesa)
create table if not exists public.account_transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  bank_account_id uuid not null references public.bank_accounts (id) on delete cascade,
  type text not null check (type in ('deposit', 'withdrawal', 'transfer')),
  amount numeric(14,2) not null check (amount > 0),
  reference text,
  note text,
  transaction_date date not null default current_date,
  transfer_to_account_id uuid references public.bank_accounts (id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists idx_account_transactions_bank_account_id
  on public.account_transactions (bank_account_id);
create index if not exists idx_account_transactions_user_date
  on public.account_transactions (user_id, transaction_date desc);

alter table public.account_transactions enable row level security;

drop policy if exists "Users can manage own account_transactions" on public.account_transactions;
drop policy if exists "account_transactions_select" on public.account_transactions;
drop policy if exists "account_transactions_insert" on public.account_transactions;
drop policy if exists "account_transactions_update" on public.account_transactions;
drop policy if exists "account_transactions_delete" on public.account_transactions;

-- Re-create policies (idempotent after DROP above)
create policy "account_transactions_select"
  on public.account_transactions for select
  using (auth.uid() = user_id);
create policy "account_transactions_insert"
  on public.account_transactions for insert
  with check (auth.uid() = user_id);
create policy "account_transactions_update"
  on public.account_transactions for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
create policy "account_transactions_delete"
  on public.account_transactions for delete
  using (auth.uid() = user_id);

comment on table public.account_transactions is 'Per-account movements: deposit, withdrawal, transfer. Keeps app balance in sync with real-world records.';
comment on column public.account_transactions.reference is 'External reference e.g. M-Pesa code, cheque number, bank ref';
comment on column public.account_transactions.transfer_to_account_id is 'Target account when type=transfer (same user).';
