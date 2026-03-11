-- Extend goals.period_type to include monthly and daily
alter table public.goals drop constraint if exists goals_period_type_check;
alter table public.goals add constraint goals_period_type_check
  check (period_type in ('yearly', 'quarterly', 'weekly', 'monthly', 'daily'));

comment on column public.goals.period_value is 'E.g. 2025, 2025-Q2, 2025-W22, 2025-03, 2025-03-09 for sorting and grouping';
