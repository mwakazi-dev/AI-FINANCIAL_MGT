# Fix: budget_category_id column missing

The error `Could not find the 'budget_category_id' column of 'account_transactions' in the schema cache` means the migration that adds this column hasn't been applied to your Supabase database.

## Option 1: Supabase Dashboard (recommended)

1. Go to [Supabase Dashboard](https://app.supabase.com) and open your project
2. Click **SQL Editor**
3. Paste and run this SQL:

```sql
alter table public.account_transactions
  add column if not exists budget_category_id uuid references public.budget_categories (id) on delete set null;

create index if not exists idx_account_transactions_budget_category
  on public.account_transactions (budget_category_id);

comment on column public.account_transactions.budget_category_id is 'Optional: links withdrawal to a budget category; updates category spent_amount and enables monthly savings view.';
```

4. Click **Run**
5. Reload your app

## Option 2: Supabase CLI

If your project is linked:

```bash
npx supabase db push
```

This applies all pending migrations.
