-- Category learned rules: AI learns note → category mappings from user categorizations
create table if not exists public.category_learned_rules (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  keywords text not null,
  budget_category_id uuid not null references public.budget_categories (id) on delete cascade,
  hit_count int not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, keywords)
);

create index if not exists idx_category_learned_user on public.category_learned_rules (user_id);

alter table public.category_learned_rules enable row level security;

drop policy if exists "category_learned_select" on public.category_learned_rules;
create policy "category_learned_select" on public.category_learned_rules for select using (auth.uid() = user_id);

drop policy if exists "category_learned_insert" on public.category_learned_rules;
create policy "category_learned_insert" on public.category_learned_rules for insert with check (auth.uid() = user_id);

drop policy if exists "category_learned_update" on public.category_learned_rules;
create policy "category_learned_update" on public.category_learned_rules for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "category_learned_delete" on public.category_learned_rules;
create policy "category_learned_delete" on public.category_learned_rules for delete using (auth.uid() = user_id);

drop trigger if exists category_learned_rules_updated_at on public.category_learned_rules;
create trigger category_learned_rules_updated_at before update on public.category_learned_rules
  for each row execute function public.set_updated_at();
