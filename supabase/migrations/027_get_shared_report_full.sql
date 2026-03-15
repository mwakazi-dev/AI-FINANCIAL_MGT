-- RPC: Return full report snapshot for share link (for unauthenticated advisors)
-- Replaces minimal response with full categoryData, incomeVsExpense, accounts
create or replace function public.get_shared_report(token_input uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid;
  exp timestamp with time zone;
  cat_json jsonb;
  inc_exp_json jsonb;
  acc_json jsonb;
  cur text;
  start_date date;
  end_date date;
begin
  select user_id, expires_at into uid, exp
  from report_shares
  where share_token = token_input;
  if uid is null or exp < now() then
    return null;
  end if;

  end_date := current_date;
  start_date := end_date - interval '3 months';

  select coalesce(currency, 'USD') into cur from profiles where id = uid limit 1;

  -- Category data from budget_categories
  with budget as (select id from budgets where user_id = uid order by created_at desc limit 1),
       cats as (select bc.name, bc.spent_amount from budget_categories bc join budget b on bc.budget_id = b.id where bc.spent_amount > 0)
  select coalesce(jsonb_agg(jsonb_build_object('name', name, 'spent', spent_amount) order by spent_amount desc), '[]'::jsonb) into cat_json from cats;

  -- Income vs expense by month
  with txs as (
    select transaction_date, type, amount from account_transactions
    where user_id = uid and transaction_date >= start_date and transaction_date <= end_date
  ),
  by_month as (
    select to_char(transaction_date, 'MM/YY') as month,
           sum(case when type = 'deposit' then amount else 0 end) as income,
           sum(case when type = 'withdrawal' then amount else 0 end) as expense
    from txs group by to_char(transaction_date, 'YYYY-MM')
  )
  select coalesce(jsonb_agg(jsonb_build_object('month', month, 'income', income, 'expense', expense) order by month), '[]'::jsonb) into inc_exp_json from by_month;

  -- Accounts
  select coalesce(jsonb_agg(jsonb_build_object('name', name, 'balance', balance, 'currency', coalesce(currency, 'USD')) order by created_at), '[]'::jsonb)
  into acc_json from bank_accounts where user_id = uid;

  return jsonb_build_object(
    'valid', true,
    'user_id', uid,
    'currency', cur,
    'period', to_char(start_date, 'YYYY-MM-DD') || ' to ' || to_char(end_date, 'YYYY-MM-DD'),
    'categoryData', coalesce(cat_json, '[]'::jsonb),
    'incomeVsExpense', coalesce(inc_exp_json, '[]'::jsonb),
    'accounts', coalesce(acc_json, '[]'::jsonb)
  );
end;
$$;
