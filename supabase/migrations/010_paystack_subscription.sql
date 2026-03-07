-- Paystack subscription code for "Manage subscription" / restore link
alter table public.profiles
  add column if not exists paystack_subscription_code text;

comment on column public.profiles.paystack_subscription_code is 'Paystack subscription code (SUB_xxx) for billing portal link';
