-- Store subscription billing interval (monthly / yearly)
alter table public.profiles
  add column if not exists subscription_interval text;
