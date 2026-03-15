-- Drop the combined FOR ALL policy and replace with explicit per-command
-- policies that include WITH CHECK for INSERT/UPDATE, fixing the RLS error
-- that silently blocks inserts created from the AI chat agent.

drop policy if exists "Users can manage own budgets" on public.budgets;
drop policy if exists "Users can manage categories of own budgets" on public.budget_categories;
drop policy if exists "budgets_select" on public.budgets;
drop policy if exists "budgets_insert" on public.budgets;
drop policy if exists "budgets_update" on public.budgets;
drop policy if exists "budgets_delete" on public.budgets;
drop policy if exists "budget_categories_select" on public.budget_categories;
drop policy if exists "budget_categories_insert" on public.budget_categories;
drop policy if exists "budget_categories_update" on public.budget_categories;
drop policy if exists "budget_categories_delete" on public.budget_categories;

-- budgets
create policy "budgets_select" on public.budgets
  for select using (auth.uid() = user_id);

create policy "budgets_insert" on public.budgets
  for insert with check (auth.uid() = user_id);

create policy "budgets_update" on public.budgets
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "budgets_delete" on public.budgets
  for delete using (auth.uid() = user_id);

-- budget_categories (access via parent budget ownership)
create policy "budget_categories_select" on public.budget_categories
  for select using (
    exists (select 1 from public.budgets b where b.id = budget_id and b.user_id = auth.uid())
  );

create policy "budget_categories_insert" on public.budget_categories
  for insert with check (
    exists (select 1 from public.budgets b where b.id = budget_id and b.user_id = auth.uid())
  );

create policy "budget_categories_update" on public.budget_categories
  for update using (
    exists (select 1 from public.budgets b where b.id = budget_id and b.user_id = auth.uid())
  ) with check (
    exists (select 1 from public.budgets b where b.id = budget_id and b.user_id = auth.uid())
  );

create policy "budget_categories_delete" on public.budget_categories
  for delete using (
    exists (select 1 from public.budgets b where b.id = budget_id and b.user_id = auth.uid())
  );
