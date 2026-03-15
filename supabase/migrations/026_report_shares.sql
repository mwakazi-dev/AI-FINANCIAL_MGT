-- Report shares: read-only links for advisors (e.g. share with financial advisor)
create table if not exists public.report_shares (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  share_token uuid unique not null default gen_random_uuid(),
  expires_at timestamptz not null default (now() + interval '30 days'),
  created_at timestamptz not null default now()
);

create index if not exists idx_report_shares_token on public.report_shares (share_token);
create index if not exists idx_report_shares_user on public.report_shares (user_id);

alter table public.report_shares enable row level security;

create policy "report_shares_select_own"
  on public.report_shares for select
  using (auth.uid() = user_id);

create policy "report_shares_insert_own"
  on public.report_shares for insert
  with check (auth.uid() = user_id);

create policy "report_shares_delete_own"
  on public.report_shares for delete
  using (auth.uid() = user_id);

comment on table public.report_shares is 'Shareable read-only report links for advisors. Token allows unauthenticated access to a snapshot.';

-- RPC: Fetch report data by share token (for advisors viewing shared link)
-- Uses SECURITY DEFINER to read user data; validates token and expiry
create or replace function public.get_shared_report(token_input uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid;
  exp timestamp with time zone;
  result jsonb;
begin
  select user_id, expires_at into uid, exp
  from report_shares
  where share_token = token_input;
  if uid is null or exp < now() then
    return null;
  end if;
  -- Return minimal JSON for the report (structure matches reportsData types)
  -- The client will call this and render; we return placeholder - actual data built client-side via service
  -- For now return user_id so client can fetch; in production you'd build full snapshot here
  select jsonb_build_object(
    'user_id', uid,
    'valid', true
  ) into result;
  return result;
end;
$$;
