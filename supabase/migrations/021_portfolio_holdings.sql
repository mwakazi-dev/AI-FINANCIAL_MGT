-- Portfolio holdings: manual tracker for stocks, ETFs, mutual funds, etc.
create table if not exists public.portfolio_holdings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  symbol text not null,
  name text,
  asset_type text not null default 'stock' check (asset_type in ('stock', 'etf', 'mutual_fund', 'bond', 'cash', 'other')),
  quantity numeric(18,6) not null check (quantity > 0),
  avg_cost numeric(14,4) not null default 0,
  currency text not null default 'USD',
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_portfolio_holdings_user on public.portfolio_holdings (user_id);

alter table public.portfolio_holdings enable row level security;

drop policy if exists "portfolio_holdings_select" on public.portfolio_holdings;
create policy "portfolio_holdings_select" on public.portfolio_holdings for select using (auth.uid() = user_id);

drop policy if exists "portfolio_holdings_insert" on public.portfolio_holdings;
create policy "portfolio_holdings_insert" on public.portfolio_holdings for insert with check (auth.uid() = user_id);

drop policy if exists "portfolio_holdings_update" on public.portfolio_holdings;
create policy "portfolio_holdings_update" on public.portfolio_holdings for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "portfolio_holdings_delete" on public.portfolio_holdings;
create policy "portfolio_holdings_delete" on public.portfolio_holdings for delete using (auth.uid() = user_id);

create or replace function public.set_portfolio_holdings_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;
drop trigger if exists portfolio_holdings_updated_at on public.portfolio_holdings;
create trigger portfolio_holdings_updated_at before update on public.portfolio_holdings
  for each row execute function public.set_portfolio_holdings_updated_at();
