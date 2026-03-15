-- Settings: notification preferences, achievement badges, family/shared access

-- User preferences (notification prefs, etc.)
create table if not exists public.user_preferences (
  user_id uuid primary key references auth.users (id) on delete cascade,
  notification_budget_reminders boolean default true,
  notification_weekly_summary boolean default true,
  notification_goal_reminders boolean default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.user_preferences enable row level security;
create policy "user_preferences_select" on public.user_preferences for select using (auth.uid() = user_id);
create policy "user_preferences_insert" on public.user_preferences for insert with check (auth.uid() = user_id);
create policy "user_preferences_update" on public.user_preferences for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Achievement badges (e.g. streak_7, streak_30, streak_90)
create table if not exists public.user_achievements (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  badge_id text not null,
  unlocked_at timestamptz not null default now(),
  unique(user_id, badge_id)
);

create index if not exists idx_user_achievements_user on public.user_achievements (user_id);
alter table public.user_achievements enable row level security;
create policy "user_achievements_select" on public.user_achievements for select using (auth.uid() = user_id);
create policy "user_achievements_insert" on public.user_achievements for insert with check (auth.uid() = user_id);

-- Family / shared dashboard access (read-only link for family)
create table if not exists public.family_shares (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  share_token text not null unique default md5(random()::text || clock_timestamp()::text),
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_family_shares_token on public.family_shares (share_token);
alter table public.family_shares enable row level security;
create policy "family_shares_select" on public.family_shares for select using (auth.uid() = user_id);
create policy "family_shares_insert" on public.family_shares for insert with check (auth.uid() = user_id);
create policy "family_shares_delete" on public.family_shares for delete using (auth.uid() = user_id);

-- Public RPC for family share view (read-only snapshot, no auth required for viewing)
create or replace function public.get_shared_family_dashboard(token_input text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid;
  exp timestamptz;
  prof jsonb;
  accts jsonb;
  budgets_summary jsonb;
  total_balance numeric := 0;
  currency text := 'USD';
begin
  select user_id, expires_at into uid, exp from family_shares where share_token = token_input;
  if uid is null or exp < now() then
    return jsonb_build_object('error', 'Invalid or expired link');
  end if;
  
  select to_jsonb(p) into prof from profiles p where id = uid;
  select jsonb_agg(jsonb_build_object('name', name, 'balance', balance, 'currency', currency))
    into accts from bank_accounts where user_id = uid;
  select coalesce((select sum(balance) from bank_accounts where user_id = uid), 0) into total_balance;
  select (select currency from profiles where id = uid limit 1) into currency;
  
  select jsonb_agg(
    jsonb_build_object('name', b.name, 'total', b.total_amount, 'period', b.period)
  ) into budgets_summary
  from budgets b where b.user_id = uid and b.end_date >= current_date;
  
  return jsonb_build_object(
    'profile', prof,
    'accounts', coalesce(accts, '[]'::jsonb),
    'total_balance', total_balance,
    'currency', coalesce(currency, 'USD'),
    'budgets', coalesce(budgets_summary, '[]'::jsonb)
  );
end;
$$;
