-- Bills: track which budget period the last payment was recorded for (prevents double-counting)
alter table public.bills add column if not exists last_paid_budget_id uuid references public.budgets(id) on delete set null;
comment on column public.bills.last_paid_budget_id is 'Budget period for which this bill was last marked as paid; prevents double-counting when same period selected again';
