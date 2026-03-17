-- RPC to create budgets, bypassing RLS. Fixes "row-level security policy" errors
-- when auth.uid() or session sync causes direct inserts to fail.

create or replace function public.create_budget(
  p_name text,
  p_period text default 'monthly',
  p_total_amount numeric default 0,
  p_start_date date default current_date,
  p_end_date date default null,
  p_categories jsonb default '[]'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  bid uuid;
  cat jsonb;
  cat_rec record;
begin
  if uid is null then
    return jsonb_build_object('ok', false, 'error', 'Not authenticated');
  end if;
  if p_end_date is null then
    p_end_date := (date_trunc('month', p_start_date) + interval '1 month - 1 day')::date;
  end if;
  insert into public.budgets (user_id, name, period, total_amount, start_date, end_date)
  values (uid, p_name, p_period, p_total_amount, p_start_date, p_end_date)
  returning id into bid;
  for cat_rec in select * from jsonb_to_recordset(p_categories) as x(name text, planned_amount numeric, icon text)
  loop
    if cat_rec.name is not null and cat_rec.name <> '' and coalesce(cat_rec.planned_amount, 0) >= 0 then
      insert into public.budget_categories (budget_id, name, planned_amount, spent_amount, icon)
      values (bid, cat_rec.name, coalesce(cat_rec.planned_amount, 0), 0, cat_rec.icon);
    end if;
  end loop;
  return jsonb_build_object('ok', true, 'id', bid);
exception when others then
  return jsonb_build_object('ok', false, 'error', sqlerrm);
end;
$$;
