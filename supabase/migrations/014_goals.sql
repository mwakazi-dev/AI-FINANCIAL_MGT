-- Goals: yearly, quarterly, weekly with full CRUD and Akili integration
create table if not exists public.goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null,
  description text,
  period_type text not null check (period_type in ('yearly', 'quarterly', 'weekly')),
  period_value text not null,
  due_date date,
  category text check (category in ('financial', 'health', 'personal', 'career', 'learning', 'other')),
  target_amount numeric(14,2),
  currency text,
  status text not null default 'active' check (status in ('active', 'completed', 'cancelled')),
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_goals_user_period
  on public.goals (user_id, period_type, period_value);
create index if not exists idx_goals_user_status
  on public.goals (user_id, status);

alter table public.goals enable row level security;

drop policy if exists "goals_select" on public.goals;
drop policy if exists "goals_insert" on public.goals;
drop policy if exists "goals_update" on public.goals;
drop policy if exists "goals_delete" on public.goals;

create policy "goals_select" on public.goals for select using (auth.uid() = user_id);
create policy "goals_insert" on public.goals for insert with check (auth.uid() = user_id);
create policy "goals_update" on public.goals for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "goals_delete" on public.goals for delete using (auth.uid() = user_id);

comment on table public.goals is 'User goals by period: yearly, quarterly, weekly. Used for life and financial improvement; manageable by Akili.';
comment on column public.goals.period_value is 'E.g. 2025, 2025-Q2, 2025-W22 for sorting and grouping';
comment on column public.goals.target_amount is 'Optional; for financial goals (save X, earn X)';
