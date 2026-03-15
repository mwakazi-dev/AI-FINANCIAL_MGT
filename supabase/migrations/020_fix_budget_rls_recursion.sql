-- Fix infinite recursion: budgets <-> budget_members policies reference each other.
-- Use SECURITY DEFINER functions that bypass RLS for the checks.
create or replace function public.user_can_access_budget(bid uuid)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (select 1 from public.budgets where id = bid and user_id = auth.uid())
     or exists (select 1 from public.budget_members where budget_id = bid and user_id = auth.uid());
$$;

-- Owner-only check (used by budget_members policies to avoid any direct SELECT on budgets from policies)
create or replace function public.user_is_budget_owner(bid uuid)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (select 1 from public.budgets where id = bid and user_id = auth.uid());
$$;

-- Recreate budgets policies using the helper (no recursion)
drop policy if exists "budgets_select" on public.budgets;
create policy "budgets_select" on public.budgets
  for select using (public.user_can_access_budget(id));

drop policy if exists "budgets_update" on public.budgets;
create policy "budgets_update" on public.budgets
  for update using (public.user_can_access_budget(id))
  with check (public.user_can_access_budget(id));

-- Recreate budget_categories policies using the helper
drop policy if exists "budget_categories_select" on public.budget_categories;
create policy "budget_categories_select" on public.budget_categories
  for select using (public.user_can_access_budget(budget_id));

drop policy if exists "budget_categories_insert" on public.budget_categories;
create policy "budget_categories_insert" on public.budget_categories
  for insert with check (public.user_can_access_budget(budget_id));

drop policy if exists "budget_categories_update" on public.budget_categories;
create policy "budget_categories_update" on public.budget_categories
  for update using (public.user_can_access_budget(budget_id))
  with check (public.user_can_access_budget(budget_id));

drop policy if exists "budget_categories_delete" on public.budget_categories;
create policy "budget_categories_delete" on public.budget_categories
  for delete using (public.user_can_access_budget(budget_id));

-- Simplify budget_members_select to avoid recursion (members see own rows; owners see via the helper when needed)
drop policy if exists "budget_members_select" on public.budget_members;
create policy "budget_members_select" on public.budget_members
  for select using (
    auth.uid() = user_id
    or public.user_can_access_budget(budget_id)
  );

drop policy if exists "budget_members_insert" on public.budget_members;
create policy "budget_members_insert" on public.budget_members
  for insert with check (
    public.user_is_budget_owner(budget_id)
    or auth.uid() = user_id
  );

drop policy if exists "budget_members_delete" on public.budget_members;
create policy "budget_members_delete" on public.budget_members
  for delete using (
    auth.uid() = user_id
    or public.user_is_budget_owner(budget_id)
  );
