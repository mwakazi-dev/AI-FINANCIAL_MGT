-- Fix RLS so INSERT is allowed: policy must have WITH CHECK for new rows
drop policy if exists "Users can manage own bank accounts" on public.bank_accounts;

create policy "Users can manage own bank accounts"
  on public.bank_accounts
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
