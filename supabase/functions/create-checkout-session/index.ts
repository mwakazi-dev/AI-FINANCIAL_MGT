// Paystack: initialize transaction with subscription plan. Returns authorization_url.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.0';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  try {
    const body = await req.json().catch(() => ({})) as {
      access_token?: string;
      interval?: 'monthly' | 'yearly';
      callback_url?: string;
    };

    let token: string | null = null;
    const authHeader = req.headers.get('Authorization');
    if (authHeader?.startsWith('Bearer ')) {
      token = authHeader.slice(7);
    } else {
      token = body.access_token ?? null;
    }
    if (!token) {
      return new Response(JSON.stringify({ error: 'Missing authorization' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
    const supabase = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: `Bearer ${token}` } },
    });
    const { data: { user }, error: authError } = await supabase.auth.getUser(token);
    if (authError || !user?.email) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const secretKey = Deno.env.get('PAYSTACK_SECRET_KEY');
    const monthlyCode = Deno.env.get('PAYSTACK_PLAN_CODE_MONTHLY');
    const yearlyCode = Deno.env.get('PAYSTACK_PLAN_CODE_YEARLY');

    const interval = body.interval ?? 'monthly';
    const planCode = interval === 'yearly' ? yearlyCode : monthlyCode;

    if (!secretKey || !planCode) {
      return new Response(JSON.stringify({ error: `Paystack not configured (missing ${interval} plan)` }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Paystack expects `amount` to match the plan pricing (in the plan's minor currency unit).
    // For KES: common convention is cents => multiplier 100 (e.g. KES 1,905.00 => 190500).
    const usdMonthly = parseFloat(Deno.env.get('PAYSTACK_USD_PRICE_MONTHLY') ?? '15');
    const usdYearly = parseFloat(Deno.env.get('PAYSTACK_USD_PRICE_YEARLY') ?? '99');
    const kesPerUsd = parseFloat(Deno.env.get('PAYSTACK_KES_PER_USD') ?? '127');
    const kesMinorMultiplier = parseFloat(Deno.env.get('PAYSTACK_KES_MINOR_MULTIPLIER') ?? '100');

    const planMonthlyMinorEnv = Deno.env.get('PAYSTACK_PLAN_AMOUNT_MONTHLY_MINOR');
    const planYearlyMinorEnv = Deno.env.get('PAYSTACK_PLAN_AMOUNT_YEARLY_MINOR');
    const planAmountMonthlyMinor = planMonthlyMinorEnv
      ? Number(planMonthlyMinorEnv)
      : Math.round(usdMonthly * kesPerUsd * kesMinorMultiplier);
    const planAmountYearlyMinor = planYearlyMinorEnv
      ? Number(planYearlyMinorEnv)
      : Math.round(usdYearly * kesPerUsd * kesMinorMultiplier);

    const amountMinor = interval === 'yearly' ? planAmountYearlyMinor : planAmountMonthlyMinor;
    if (!Number.isFinite(amountMinor) || amountMinor <= 0) {
      return new Response(JSON.stringify({ error: 'Invalid Paystack plan amount (check env vars)' }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const res = await fetch('https://api.paystack.co/transaction/initialize', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${secretKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        email: user.email,
        amount: amountMinor,
        plan: planCode,
        metadata: { user_id: user.id },
        ...(body.callback_url ? {
          callback_url: `${supabaseUrl}/functions/v1/payment-redirect?redirect=${encodeURIComponent(body.callback_url)}`,
        } : {}),
      }),
    });
    const json = await res.json();
    if (!json.status || !json.data?.authorization_url) {
      return new Response(JSON.stringify({ error: json.message || 'Paystack error' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    return new Response(JSON.stringify({ url: json.data.authorization_url }), {
      status: 200,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (e) {
    console.error(e);
    return new Response(JSON.stringify({ error: e instanceof Error ? e.message : 'Unknown error' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
