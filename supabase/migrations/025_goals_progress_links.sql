-- Goals: progress bars, links to accounts/budgets, savings plans, milestones, reminders
alter table public.goals
  add column if not exists current_amount numeric(14,2) not null default 0,
  add column if not exists bank_account_id uuid references public.bank_accounts (id) on delete set null,
  add column if not exists budget_id uuid references public.budgets (id) on delete set null,
  add column if not exists monthly_savings_target numeric(14,2),
  add column if not exists reminder_enabled boolean not null default false,
  add column if not exists reminder_days_before int not null default 1,
  add column if not exists last_celebrated_milestone int not null default 0;

create index if not exists idx_goals_bank_account on public.goals (bank_account_id);
create index if not exists idx_goals_budget on public.goals (budget_id);

comment on column public.goals.current_amount is 'Amount saved/progress toward target (manual or from linked account)';
comment on column public.goals.bank_account_id is 'Optional: link goal to account where savings are tracked';
comment on column public.goals.budget_id is 'Optional: link goal to budget';
comment on column public.goals.monthly_savings_target is 'E.g. Save 10000/month for this goal';
comment on column public.goals.last_celebrated_milestone is 'Last % milestone celebrated (25, 50, 75, 100)';
