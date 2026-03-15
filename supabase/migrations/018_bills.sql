-- Bills / recurring expenses with due dates for reminders
create table if not exists public.bills (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null,
  amount numeric(14,2) not null,
  currency text not null default 'USD',
  due_date date not null,
  recurrence text not null default 'monthly' check (recurrence in ('none', 'monthly', 'yearly')),
  budget_category_id uuid references public.budget_categories (id) on delete set null,
  reminder_days_before int not null default 3,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_bills_user_id on public.bills (user_id);
create index if not exists idx_bills_due_date on public.bills (due_date);
create index if not exists idx_bills_user_due on public.bills (user_id, due_date);

alter table public.bills enable row level security;

drop policy if exists "bills_select" on public.bills;
create policy "bills_select" on public.bills for select using (auth.uid() = user_id);

drop policy if exists "bills_insert" on public.bills;
create policy "bills_insert" on public.bills for insert with check (auth.uid() = user_id);

drop policy if exists "bills_update" on public.bills;
create policy "bills_update" on public.bills for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "bills_delete" on public.bills;
create policy "bills_delete" on public.bills for delete using (auth.uid() = user_id);
