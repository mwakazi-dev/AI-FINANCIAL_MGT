# Stripe subscription setup (legacy)

**The app now uses Paystack for subscriptions (Kenya & Africa).** See **[PAYSTACK_SETUP.md](./PAYSTACK_SETUP.md)** for current setup.

The instructions below are kept for reference if you switch back to Stripe.

---

Subscribe and Restore use Supabase Edge Functions that talk to Stripe. Follow these steps so the flow works end-to-end.

## 1. Stripe account and product

1. Create a [Stripe](https://stripe.com) account (or use existing).
2. In **Stripe Dashboard → Products** create a product, e.g. "Premium".
3. Add a **recurring price** (e.g. $5.99/month). Copy the **Price ID** (starts with `price_`).

## 2. Supabase Edge Function secrets

In **Supabase Dashboard → Project Settings → Edge Functions** (or via CLI), set:

| Secret                     | Value / where to get it |
|----------------------------|--------------------------|
| `STRIPE_SECRET_KEY`        | Stripe Dashboard → Developers → API keys → Secret key |
| `STRIPE_PRICE_ID_MONTHLY`  | The Price ID from step 1 (e.g. `price_xxx`) |
| `STRIPE_WEBHOOK_SECRET`    | From step 3 below |

`SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are usually set by Supabase; ensure the webhook function can read them.

## 3. Deploy Edge Functions and webhook

1. Deploy the functions (from project root):

   ```bash
   npx supabase functions deploy create-checkout-session
   npx supabase functions deploy create-portal-session
   npx supabase functions deploy stripe-webhook
   ```

2. **Stripe webhook** (so Stripe can notify your backend when someone subscribes):
   - Stripe Dashboard → Developers → Webhooks → Add endpoint.
   - **Endpoint URL**: `https://<PROJECT_REF>.supabase.co/functions/v1/stripe-webhook`
   - **Events**: `checkout.session.completed`, `customer.subscription.updated`, `customer.subscription.deleted`.
   - Copy the **Signing secret** (starts with `whsec_`) and set it as `STRIPE_WEBHOOK_SECRET` in Supabase Edge Function secrets.

## 4. Run migration

Apply the profile column for Stripe customer id:

```bash
npx supabase db push
# or apply supabase/migrations/009_stripe_customer.sql manually
```

## 5. Test

- In the app, tap **Subscribe** in the upgrade modal. You should be sent to Stripe Checkout.
- After paying (use test card `4242 4242 4242 4242` in test mode), the webhook should set the profile to Premium.
- **Restore** opens the Stripe Billing Portal (only after at least one successful checkout so `stripe_customer_id` is set).

## Optional: success URL after checkout

Checkout is configured to return to your app origin. For mobile, the success/cancel URLs use the `Origin` / `Referer` header from the request. For a custom success screen you can change the URLs in `supabase/functions/create-checkout-session/index.ts` (`successUrl` / `cancelUrl`).
