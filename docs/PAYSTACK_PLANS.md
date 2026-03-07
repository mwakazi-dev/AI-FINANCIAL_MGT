# Paystack plans to create (match app pricing)

Your app shows **$5.99/month** and **$49/year**. For Kenya (KES), create these in Paystack.

---

## Option A: One plan (monthly only)

Use this if you only want to support monthly billing for now.

| Field     | Value |
|----------|--------|
| **Name** | Premium Monthly |
| **Interval** | `monthly` |
| **Amount** | `59900` |
| **Currency** | `KES` |

- **59900** = 599 KES (smallest unit is 1 KES, so 599 KES = 59900).
- 599 KES ≈ $4.50–5 (adjust if you want a different KES price).

**Plan code** you get (e.g. `PLN_xxxxxxxxxx`) → set as **`PAYSTACK_PLAN_CODE_MONTHLY`** in Supabase Edge Function secrets.

---

## Option B: Monthly + yearly (recommended)

Create **two** plans so users can choose monthly or yearly (like the app’s “save 30%” message).

### Plan 1 – Monthly

| Field     | Value |
|----------|--------|
| **Name** | Premium Monthly |
| **Interval** | `monthly` |
| **Amount** | `59900` |
| **Currency** | `KES` |

→ Use this plan code as **`PAYSTACK_PLAN_CODE_MONTHLY`** (used by the app’s Subscribe button today).

### Plan 2 – Yearly

| Field     | Value |
|----------|--------|
| **Name** | Premium Yearly |
| **Interval** | `annually` |
| **Amount** | `499900` |
| **Currency** | `KES` |

- **499900** = 4,999 KES/year (≈ “save 30%” vs 12 × 599 = 7,188 KES).
- Store this plan code if you add a “Subscribe yearly” option later (e.g. **`PAYSTACK_PLAN_CODE_YEARLY`**).

---

## Creating the plan(s) in Paystack

1. **Dashboard:** [Paystack Dashboard → Plans](https://dashboard.paystack.com/#/plans) → **Create plan**.
2. **API:** `POST https://api.paystack.co/plan` with:
   - `Authorization: Bearer sk_...`
   - Body (monthly example):
     ```json
     {
       "name": "Premium Monthly",
       "interval": "monthly",
       "amount": 59900,
       "currency": "KES"
     }
     ```
   - Response includes `plan_code` (e.g. `PLN_xxx`) → use that in **`PAYSTACK_PLAN_CODE_MONTHLY`**.

---

## Summary for your app

- **Create at least:** one **monthly** plan (59900 KES, interval `monthly`) and set its **plan code** as **`PAYSTACK_PLAN_CODE_MONTHLY`**.
- **Optional:** create a **yearly** plan (499900 KES, interval `annually`) for a future “Subscribe yearly” option.
- Amounts are always in **smallest currency unit** (for KES, 1 KES = 1 unit; so 599 KES = **59900**).
