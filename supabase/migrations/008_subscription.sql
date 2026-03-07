-- Freemium: subscription tier and usage tracking
alter table public.profiles
  add column if not exists subscription_tier text not null default 'free' check (subscription_tier in ('free', 'premium')),
  add column if not exists subscription_expires_at timestamptz,
  add column if not exists last_invest_advice_at timestamptz;

comment on column public.profiles.subscription_tier is 'free | premium';
comment on column public.profiles.subscription_expires_at is 'When premium expires; null = free or lifetime';
comment on column public.profiles.last_invest_advice_at is 'Last time user used Get AI advice (free tier: 1/month)';
