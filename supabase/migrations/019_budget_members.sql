-- Shared budgets: budget_members table + share token for household sharing
create table if not exists public.budget_members (
  id uuid primary key default gen_random_uuid(),
  budget_id uuid not null references public.budgets (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null default 'member' check (role in ('owner', 'member')),
  joined_at timestamptz not null default now(),
  unique(budget_id, user_id)
);

create index if not exists idx_budget_members_budget on public.budget_members (budget_id);
create index if not exists idx_budget_members_user on public.budget_members (user_id);

alter table public.budget_members enable row level security;

create policy "budget_members_select" on public.budget_members
  for select using (
    auth.uid() = user_id
    or exists (select 1 from public.budgets b where b.id = budget_id and b.user_id = auth.uid())
  );

create policy "budget_members_insert" on public.budget_members
  for insert with check (
    exists (select 1 from public.budgets b where b.id = budget_id and b.user_id = auth.uid())
    or auth.uid() = user_id
  );

create policy "budget_members_delete" on public.budget_members
  for delete using (
    auth.uid() = user_id
    or exists (select 1 from public.budgets b where b.id = budget_id and b.user_id = auth.uid())
  );

-- Share token: owner generates link; anyone with token can join
alter table public.budgets add column if not exists share_token uuid unique default gen_random_uuid();

-- RPC: join a budget by share token (called by the invitee when opening share link)
create or replace function public.join_budget_by_token(token_input uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  bid uuid;
  uid uuid := auth.uid();
begin
  if uid is null then
    return jsonb_build_object('ok', false, 'error', 'Not authenticated');
  end if;
  select id into bid from budgets where share_token = token_input;
  if bid is null then
    return jsonb_build_object('ok', false, 'error', 'Invalid or expired link');
  end if;
  if exists (select 1 from budgets where id = bid and user_id = uid) then
    return jsonb_build_object('ok', true, 'message', 'Already owner');
  end if;
  if exists (select 1 from budget_members where budget_id = bid and user_id = uid) then
    return jsonb_build_object('ok', true, 'message', 'Already member');
  end if;
  insert into budget_members (budget_id, user_id, role) values (bid, uid, 'member');
  return jsonb_build_object('ok', true, 'budget_id', bid);
exception when unique_violation then
  return jsonb_build_object('ok', true, 'message', 'Already member');
end;
$$;

-- RPC: regenerate share token (owner only)
create or replace function public.regenerate_budget_share_token(budget_id_input uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  new_token uuid;
begin
  if uid is null then
    return jsonb_build_object('ok', false, 'error', 'Not authenticated');
  end if;
  if not exists (select 1 from budgets where id = budget_id_input and user_id = uid) then
    return jsonb_build_object('ok', false, 'error', 'Not budget owner');
  end if;
  update budgets set share_token = gen_random_uuid(), updated_at = now() where id = budget_id_input returning share_token into new_token;
  return jsonb_build_object('ok', true, 'share_token', new_token);
end;
$$;

-- Update budgets RLS: allow access for owners OR members
drop policy if exists "budgets_select" on public.budgets;
create policy "budgets_select" on public.budgets
  for select using (
    auth.uid() = user_id
    or exists (select 1 from public.budget_members m where m.budget_id = id and m.user_id = auth.uid())
  );

drop policy if exists "budgets_update" on public.budgets;
create policy "budgets_update" on public.budgets
  for update using (
    auth.uid() = user_id
    or exists (select 1 from public.budget_members m where m.budget_id = id and m.user_id = auth.uid())
  ) with check (
    auth.uid() = user_id
    or exists (select 1 from public.budget_members m where m.budget_id = id and m.user_id = auth.uid())
  );

-- budget_categories: allow access for budget owners OR members
drop policy if exists "budget_categories_select" on public.budget_categories;
create policy "budget_categories_select" on public.budget_categories
  for select using (
    exists (
      select 1 from public.budgets b
      where b.id = budget_id
      and (b.user_id = auth.uid() or exists (select 1 from public.budget_members m where m.budget_id = b.id and m.user_id = auth.uid()))
    )
  );

drop policy if exists "budget_categories_insert" on public.budget_categories;
create policy "budget_categories_insert" on public.budget_categories
  for insert with check (
    exists (
      select 1 from public.budgets b
      where b.id = budget_id
      and (b.user_id = auth.uid() or exists (select 1 from public.budget_members m where m.budget_id = b.id and m.user_id = auth.uid()))
    )
  );

drop policy if exists "budget_categories_update" on public.budget_categories;
create policy "budget_categories_update" on public.budget_categories
  for update using (
    exists (
      select 1 from public.budgets b
      where b.id = budget_id
      and (b.user_id = auth.uid() or exists (select 1 from public.budget_members m where m.budget_id = b.id and m.user_id = auth.uid()))
    )
  ) with check (
    exists (
      select 1 from public.budgets b
      where b.id = budget_id
      and (b.user_id = auth.uid() or exists (select 1 from public.budget_members m where m.budget_id = b.id and m.user_id = auth.uid()))
    )
  );

drop policy if exists "budget_categories_delete" on public.budget_categories;
create policy "budget_categories_delete" on public.budget_categories
  for delete using (
    exists (
      select 1 from public.budgets b
      where b.id = budget_id
      and (b.user_id = auth.uid() or exists (select 1 from public.budget_members m where m.budget_id = b.id and m.user_id = auth.uid()))
    )
  );
