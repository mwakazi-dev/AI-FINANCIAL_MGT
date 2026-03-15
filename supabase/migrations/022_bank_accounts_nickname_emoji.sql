-- Bank account nicknames and emojis (custom display name + emoji)
alter table public.bank_accounts
  add column if not exists nickname text,
  add column if not exists emoji text;

comment on column public.bank_accounts.nickname is 'Optional display name (e.g. "Emergency fund")';
comment on column public.bank_accounts.emoji is 'Optional emoji for account card (e.g. 💰 🏦)';
