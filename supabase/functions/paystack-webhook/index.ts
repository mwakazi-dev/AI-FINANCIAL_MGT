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
  await supabase
    .from('profiles')
    .update({
      subscription_tier: 'premium',
      subscription_expires_at: expiresAt,
      ...(paystackSubscriptionCode && { paystack_subscription_code: paystackSubscriptionCode }),
      ...(interval && { subscription_interval: interval }),
    })
    .eq('id', userId);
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

  try {
    switch (event.event) {
      case 'charge.success': {
        const data = event.data as {
          metadata?: { user_id?: string };
          plan?: { interval?: string };
          subscription?: { subscription_code?: string; next_payment_date?: string };
        };
        const userId = data.metadata?.user_id;
        if (!userId) break;
        const sub = data.subscription;
        const expiresAt = sub?.next_payment_date
          ? new Date(sub.next_payment_date).toISOString()
          : null;
        const subCode = sub?.subscription_code ?? null;
        const interval = data.plan?.interval ?? null;
        await setPremium(userId, expiresAt, subCode, interval);
        break;
      }
      case 'subscription.create': {
        const data = event.data as {
          subscription_code?: string;
          next_payment_date?: string;
          plan?: { interval?: string };
          customer?: { email?: string };
        };
        const subCode = data.subscription_code ?? null;
        const expiresAt = data.next_payment_date
          ? new Date(data.next_payment_date).toISOString()
          : null;
        const interval = data.plan?.interval ?? null;
        const email = data.customer?.email;
        if (!email) break;
        const { data: list } = await supabase.auth.admin.listUsers({ perPage: 500 });
        const u = list?.users?.find((x) => x.email === email);
        if (u) await setPremium(u.id, expiresAt, subCode, interval);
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
      case 'invoice.payment_failed': {
        // Optional: could set status to 'attention' or leave premium until subscription.disable
        break;
      }
      default:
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
