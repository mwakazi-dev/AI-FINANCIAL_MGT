-- Bills: track when marked as paid (for "Mark as paid" feature)
alter table public.bills add column if not exists last_paid_at timestamptz;
comment on column public.bills.last_paid_at is 'When user last marked this bill as paid; used to advance due_date for recurring bills';
