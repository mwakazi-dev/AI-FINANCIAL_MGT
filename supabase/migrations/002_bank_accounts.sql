-- Ensure set_updated_at exists (in case 001 was not run)
create or replace function public.set_updated_at()
returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

-- Bank accounts (name, type, balance, currency)
create table if not exists public.bank_accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null,
  account_type text check (account_type in ('checking', 'savings', 'credit', 'investment', 'other')),
  balance numeric(14,2) not null default 0,
  currency text not null default 'USD',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.bank_accounts enable row level security;

create policy "Users can manage own bank accounts"
  on public.bank_accounts
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop trigger if exists bank_accounts_updated_at on public.bank_accounts;
create trigger bank_accounts_updated_at
  before update on public.bank_accounts
  for each row execute function public.set_updated_at();
