// Paystack webhook: update profiles on charge.success, subscription.create, subscription.disable.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.0';

const secretKey = Deno.env.get('PAYSTACK_SECRET_KEY');
const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

if (!secretKey || !supabaseServiceKey) {
  throw new Error('Missing PAYSTACK_SECRET_KEY or SUPABASE_SERVICE_ROLE_KEY');
}

const supabase = createClient(supabaseUrl, supabaseServiceKey);

async function verifySignature(payload: string, signature: string): Promise<boolean> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secretKey),
    { name: 'HMAC', hash: 'SHA-512' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(payload));
  const hashHex = Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return hashHex === signature;
}

async function setPremium(
  userId: string,
  expiresAt: string | null,
  paystackSubscriptionCode: string | null,
  interval: string | null = null
) {
  const update: Record<string, unknown> = {
    subscription_tier: 'premium',
    subscription_expires_at: expiresAt,
  };
  if (paystackSubscriptionCode) update.paystack_subscription_code = paystackSubscriptionCode;
  if (interval) update.subscription_interval = interval;

  console.log('setPremium:', { userId, expiresAt, paystackSubscriptionCode, interval });
  const { error } = await supabase.from('profiles').update(update).eq('id', userId);
  if (error) console.error('setPremium DB error:', error);
}

async function setFree(userId: string) {
  await supabase
    .from('profiles')
    .update({
      subscription_tier: 'free',
      subscription_expires_at: null,
    })
    .eq('id', userId);
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 });
  const rawBody = await req.text();
  const signature = req.headers.get('x-paystack-signature') ?? '';
  if (!(await verifySignature(rawBody, signature))) {
    console.error('Paystack webhook signature verification failed');
    return new Response('Invalid signature', { status: 400 });
  }

  let event: { event: string; data: Record<string, unknown> };
  try {
    event = JSON.parse(rawBody);
  } catch {
    return new Response('Invalid JSON', { status: 400 });
  }

  console.log('Webhook event:', event.event, JSON.stringify(event.data).slice(0, 500));

  try {
    switch (event.event) {
      case 'charge.success': {
        // Paystack charge.success: plan info is in plan_object, not plan
        const data = event.data as {
          metadata?: { user_id?: string };
          plan_object?: { interval?: string; plan_code?: string };
          plan?: { interval?: string; plan_code?: string };
        };
        const userId = data.metadata?.user_id;
        if (!userId) {
          console.log('charge.success: no user_id in metadata');
          break;
        }
        const planObj = data.plan_object ?? data.plan;
        const interval = planObj?.interval ?? null;
        await setPremium(userId, null, null, interval);
        break;
      }
      case 'subscription.create': {
        // subscription.create has subscription_code, next_payment_date, plan, customer
        const data = event.data as {
          subscription_code?: string;
          next_payment_date?: string;
          plan?: { interval?: string };
          customer?: { email?: string };
          metadata?: { user_id?: string };
        };
        const subCode = data.subscription_code ?? null;
        const expiresAt = data.next_payment_date
          ? new Date(data.next_payment_date).toISOString()
          : null;
        const interval = data.plan?.interval ?? null;

        // Try user_id from metadata first, then fall back to email lookup
        let userId = (data.metadata as { user_id?: string } | undefined)?.user_id;
        if (!userId) {
          const email = data.customer?.email;
          if (!email) {
            console.log('subscription.create: no user_id or email');
            break;
          }
          const { data: list } = await supabase.auth.admin.listUsers({ perPage: 500 });
          const u = list?.users?.find((x) => x.email === email);
          if (!u) {
            console.log('subscription.create: user not found for email:', email);
            break;
          }
          userId = u.id;
        }
        await setPremium(userId, expiresAt, subCode, interval);
        break;
      }
      case 'subscription.disable':
      case 'subscription.not_renew': {
        const data = event.data as {
          subscription_code?: string;
          customer?: { email?: string };
          metadata?: { user_id?: string };
        };
        const userId = data.metadata?.user_id;
        if (userId) {
          await setFree(userId);
          break;
        }
        const subCode = data.subscription_code;
        if (subCode) {
          const { data: row } = await supabase
            .from('profiles')
            .select('id')
            .eq('paystack_subscription_code', subCode)
            .single();
          if (row) await setFree((row as { id: string }).id);
          break;
        }
        const email = data.customer?.email;
        if (!email) break;
        const { data: list } = await supabase.auth.admin.listUsers({ perPage: 500 });
        const u = list?.users?.find((x) => x.email === email);
        if (u) await setFree(u.id);
        break;
      }
      default:
        console.log('Unhandled event:', event.event);
        break;
    }
  } catch (e) {
    console.error('Webhook handler error:', e);
    return new Response('Handler error', { status: 500 });
  }
  return new Response(JSON.stringify({ received: true }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
});
