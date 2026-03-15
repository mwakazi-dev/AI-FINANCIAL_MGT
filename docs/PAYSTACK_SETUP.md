# Paystack subscription setup (Kenya & Africa)

Subscribe and Restore use **Paystack** (works in Kenya, Nigeria, Ghana, South Africa, and more). The app calls Supabase Edge Functions that talk to Paystack.

## 1. Paystack account and plan

1. Sign up at [Paystack](https://paystack.com) and complete verification (e.g. [Kenya](https://paystack.com/docs/payments/accept-payments)).
2. In **Paystack Dashboard → Settings → API Keys**, copy your **Secret Key** (starts with `sk_`). Use Test key for development.
3. Create a **subscription plan**:
   - Go to **Plans** (or use the [Create Plan API](https://paystack.com/docs/api/plan#create)).
   - Create two plans:
     - **Premium Monthly:** Name: "Premium Monthly", Interval: monthly, Amount: in smallest currency unit (e.g. USD: 1500 = $15; KES: 150000 = 1500 KES), Currency: USD (or KES, NGN, etc.)
     - **Premium Yearly:** Name: "Premium Yearly", Interval: yearly, Amount: in smallest currency unit (e.g. USD: 9900 = $99; KES: 990000 = 9900 KES), Currency: USD (or KES, NGN, etc.)
   - Copy the **Plan code** (e.g. `PLN_xxxxxxxxxx`).

## 2. Supabase Edge Function secrets

In **Supabase Dashboard → Project Settings → Edge Functions** (or via CLI), set:

| Secret | Value |
|--------|--------|
| `PAYSTACK_SECRET_KEY` | Your Paystack Secret Key (sk_test_... or sk_live_...) |
| `PAYSTACK_PLAN_CODE_MONTHLY` | The plan code from step 1 (e.g. `PLN_xxx`) |

`SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are usually set already.

## 3. Deploy Edge Functions and webhook

### Prerequisites

- **Supabase CLI** (if not installed): `npm install -g supabase` or use `npx supabase` (no install).
- **Link your project** (one time, from project root):
  ```bash
  npx supabase link --project-ref xmryvjnvnfhsxmqdfuju
  ```
  When prompted, enter your database password (from Supabase Dashboard → Project Settings → Database).

### Deploy the three functions

From your **project root** (where `supabase/functions/` lives), run:

```bash
npx supabase functions deploy create-checkout-session
npx supabase functions deploy create-portal-session
npx supabase functions deploy paystack-webhook
```

Or deploy all at once:

```bash
npx supabase functions deploy create-checkout-session && npx supabase functions deploy create-portal-session && npx supabase functions deploy paystack-webhook
```

**Set secrets before or after deploy** (Supabase Dashboard → Project Settings → Edge Functions → Secrets, or CLI):

```bash
npx supabase secrets set PAYSTACK_SECRET_KEY=sk_live_your_key_here
npx supabase secrets set PAYSTACK_PLAN_CODE_MONTHLY=PLN_pp9v9g9xosz9mni
```

Replace with your real Paystack secret key and monthly plan code.

### Paystack webhook (so Paystack can notify your backend when someone pays or a subscription changes):
   - Paystack Dashboard → **Settings → API Keys & Webhooks**.
   - Set **Live Webhook URL** to: `https://xmryvjnvnfhsxmqdfuju.supabase.co/functions/v1/paystack-webhook`
   - Save. The function handles `charge.success`, `subscription.create`, `subscription.disable`, `subscription.not_renew`.

## 4. Run migrations

Apply the profile column for Paystack subscription code:

```bash
npx supabase db push
```

Or apply `supabase/migrations/010_paystack_subscription.sql` manually.

## 5. Test

- In the app, tap **Subscribe**. You should be sent to Paystack checkout (test card in test mode).
- After successful payment, the webhook sets the profile to **Premium** and stores the subscription code.
- **Restore** opens Paystack’s subscription management page (update card / cancel) and only works after at least one successful subscription.

## Currency (Kenya)

- Use **KES** when creating your plan in Paystack.
- Amount is in **smallest unit** (USD: cents, so $15 = 1500; KES: 1 KES = 1 unit, so 1500 KES = **150000**).

## Optional: Stripe

The previous Stripe-based flow is replaced by Paystack. Stripe Edge Functions (`stripe-webhook`, etc.) and `stripe_customer_id` are no longer used by the app; you can remove or keep them for reference.
