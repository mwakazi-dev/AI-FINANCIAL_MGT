-- Drop the combined policy and create explicit per-command policies.
-- This fixes "new row violates row-level security" when auth.uid() is
-- correctly set but the single FOR ALL policy doesn't apply to INSERT as expected.
drop policy if exists "Users can manage own bank accounts" on public.bank_accounts;
drop policy if exists "bank_accounts_select" on public.bank_accounts;
drop policy if exists "bank_accounts_insert" on public.bank_accounts;
drop policy if exists "bank_accounts_update" on public.bank_accounts;
drop policy if exists "bank_accounts_delete" on public.bank_accounts;

create policy "bank_accounts_select"
  on public.bank_accounts for select
  using (auth.uid() = user_id);

create policy "bank_accounts_insert"
  on public.bank_accounts for insert
  with check (auth.uid() = user_id);

create policy "bank_accounts_update"
  on public.bank_accounts for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "bank_accounts_delete"
  on public.bank_accounts for delete
  using (auth.uid() = user_id);
