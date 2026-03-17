-- Bills: track which budget category the last payment was added to (for correct revert)
alter table public.bills add column if not exists last_paid_category_id uuid references public.budget_categories(id) on delete set null;
comment on column public.bills.last_paid_category_id is 'Category we added the bill amount to when marked as paid; used when reverting to subtract from same category';
