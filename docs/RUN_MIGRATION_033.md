# Fix: last_paid_at column missing on bills

The error `Could not find the 'last_paid_at' column of 'bills' in the schema cache` means the migration that adds this column hasn't been applied to your Supabase database.

## Option 1: Supabase CLI (if linked)

```bash
supabase db push
```

## Option 2: Run SQL manually in Supabase Dashboard

1. Go to [Supabase Dashboard](https://supabase.com/dashboard) → your project
2. Open **SQL Editor**
3. Run this SQL:

```sql
alter table public.bills add column if not exists last_paid_at timestamptz;
comment on column public.bills.last_paid_at is 'When user last marked this bill as paid; used to advance due_date for recurring bills';
```

4. Click **Run**
5. Restart your app
