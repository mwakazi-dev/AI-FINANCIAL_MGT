-- Profiles (extends auth.users)
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text,
  full_name text,
  avatar_url text,
  monthly_income numeric(14,2) default 0,
  currency text not null default 'USD',
  risk_tolerance text check (risk_tolerance in ('conservative', 'moderate', 'aggressive')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Budgets
create table if not exists public.budgets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null,
  period text not null check (period in ('monthly', 'weekly')),
  total_amount numeric(14,2) not null,
  start_date date not null,
  end_date date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Budget categories
create table if not exists public.budget_categories (
  id uuid primary key default gen_random_uuid(),
  budget_id uuid not null references public.budgets (id) on delete cascade,
  name text not null,
  planned_amount numeric(14,2) not null,
  spent_amount numeric(14,2) not null default 0,
  icon text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Transactions
create table if not exists public.transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  amount numeric(14,2) not null,
  category_id uuid references public.budget_categories (id) on delete set null,
  note text,
  date date not null,
  type text not null check (type in ('income', 'expense')),
  created_at timestamptz not null default now()
);

-- Chat sessions (for AI agent)
create table if not exists public.chat_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  title text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Chat messages
create table if not exists public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.chat_sessions (id) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  content text not null,
  metadata jsonb,
  created_at timestamptz not null default now()
);

-- Dashboard widgets (AI-created or user)
create table if not exists public.dashboard_widgets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null,
  config jsonb not null default '{}',
  order_index int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- RLS
alter table public.profiles enable row level security;
alter table public.budgets enable row level security;
alter table public.budget_categories enable row level security;
alter table public.transactions enable row level security;
alter table public.chat_sessions enable row level security;
alter table public.chat_messages enable row level security;
alter table public.dashboard_widgets enable row level security;

drop policy if exists "Users can read own profile" on public.profiles;
drop policy if exists "Users can update own profile" on public.profiles;
drop policy if exists "Users can insert own profile" on public.profiles;
create policy "Users can read own profile" on public.profiles for select using (auth.uid() = id);
create policy "Users can update own profile" on public.profiles for update using (auth.uid() = id);
create policy "Users can insert own profile" on public.profiles for insert with check (auth.uid() = id);

drop policy if exists "Users can manage own budgets" on public.budgets;
drop policy if exists "Users can manage categories of own budgets" on public.budget_categories;
drop policy if exists "Users can manage own transactions" on public.transactions;
drop policy if exists "Users can manage own chat sessions" on public.chat_sessions;
drop policy if exists "Users can manage messages in own sessions" on public.chat_messages;
drop policy if exists "Users can manage own dashboard widgets" on public.dashboard_widgets;
create policy "Users can manage own budgets" on public.budgets for all using (auth.uid() = user_id);
create policy "Users can manage categories of own budgets" on public.budget_categories for all using (
  exists (select 1 from public.budgets b where b.id = budget_id and b.user_id = auth.uid())
);
create policy "Users can manage own transactions" on public.transactions for all using (auth.uid() = user_id);
create policy "Users can manage own chat sessions" on public.chat_sessions for all using (auth.uid() = user_id);
create policy "Users can manage messages in own sessions" on public.chat_messages for all using (
  exists (select 1 from public.chat_sessions s where s.id = session_id and s.user_id = auth.uid())
);
create policy "Users can manage own dashboard widgets" on public.dashboard_widgets for all using (auth.uid() = user_id);

-- Trigger: create profile on signup
create or replace function public.handle_new_user()
returns trigger as $$
begin
  insert into public.profiles (id, email, full_name)
  values (new.id, new.email, new.raw_user_meta_data->>'full_name');
  return new;
end;
$$ language plpgsql security definer;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Trigger: updated_at
create or replace function public.set_updated_at()
returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

drop trigger if exists profiles_updated_at on public.profiles;
create trigger profiles_updated_at before update on public.profiles for each row execute function public.set_updated_at();
drop trigger if exists budgets_updated_at on public.budgets;
create trigger budgets_updated_at before update on public.budgets for each row execute function public.set_updated_at();
drop trigger if exists budget_categories_updated_at on public.budget_categories;
create trigger budget_categories_updated_at before update on public.budget_categories for each row execute function public.set_updated_at();
drop trigger if exists chat_sessions_updated_at on public.chat_sessions;
create trigger chat_sessions_updated_at before update on public.chat_sessions for each row execute function public.set_updated_at();
drop trigger if exists dashboard_widgets_updated_at on public.dashboard_widgets;
create trigger dashboard_widgets_updated_at before update on public.dashboard_widgets for each row execute function public.set_updated_at();
