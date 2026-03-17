-- Fix RLS: ensure budgets INSERT and DELETE policies exist.
-- Migrations 019 and 020 only replaced SELECT/UPDATE; INSERT/DELETE from 005
-- may be missing in some setups, causing "row-level security policy" errors.

drop policy if exists "budgets_insert" on public.budgets;
create policy "budgets_insert" on public.budgets
  for insert with check (auth.uid() = user_id);

drop policy if exists "budgets_delete" on public.budgets;
create policy "budgets_delete" on public.budgets
  for delete using (auth.uid() = user_id);
