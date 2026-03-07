-- Store Stripe customer id for portal / restore
alter table public.profiles
  add column if not exists stripe_customer_id text;

comment on column public.profiles.stripe_customer_id is 'Stripe customer id for billing portal and restore';
