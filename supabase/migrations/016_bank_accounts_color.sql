-- Add optional color to bank accounts (hex, e.g. #0D9488)
alter table public.bank_accounts
  add column if not exists color text;

comment on column public.bank_accounts.color is 'Optional hex color for account card (e.g. #0D9488). User or Akili can change it.';
