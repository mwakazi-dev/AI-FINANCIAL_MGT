// Stripe webhook: update profiles on subscription events.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.0';
import Stripe from 'https://esm.sh/stripe@14.21.0?target=deno';

const stripeSecret = Deno.env.get('STRIPE_SECRET_KEY');
const webhookSecret = Deno.env.get('STRIPE_WEBHOOK_SECRET');
const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

if (!stripeSecret || !webhookSecret || !supabaseServiceKey) {
  throw new Error('Missing STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET, or SUPABASE_SERVICE_ROLE_KEY');
}

const stripe = new Stripe(stripeSecret, { apiVersion: '2023-10-16', httpClient: Stripe.createFetchHttpClient() });
const supabase = createClient(supabaseUrl, supabaseServiceKey);

async function setPremium(userId: string, expiresAt: string | null, stripeCustomerId: string | null) {
  await supabase.from('profiles').update({
    subscription_tier: 'premium',
    subscription_expires_at: expiresAt,
    ...(stripeCustomerId && { stripe_customer_id: stripeCustomerId }),
  }).eq('id', userId);
}

async function setFree(userId: string) {
  await supabase.from('profiles').update({
    subscription_tier: 'free',
    subscription_expires_at: null,
  }).eq('id', userId);
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 });
  const body = await req.text();
  const sig = req.headers.get('stripe-signature');
  if (!sig) return new Response('No signature', { status: 400 });
  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(body, sig, webhookSecret);
  } catch (e) {
    console.error('Webhook signature verification failed:', e);
    return new Response('Invalid signature', { status: 400 });
  }

  try {
    switch (event.type) {
      case 'checkout.session.completed': {
        const session = event.data.object as Stripe.Checkout.Session;
        const userId = session.client_reference_id ?? session.subscription as string | null;
        if (!userId || !session.subscription) break;
        const sub = await stripe.subscriptions.retrieve(session.subscription as string);
        const periodEnd = sub.current_period_end ? new Date(sub.current_period_end * 1000).toISOString() : null;
        const customerId = typeof session.customer === 'string' ? session.customer : session.customer?.id ?? sub.customer as string ?? null;
        await setPremium(userId, periodEnd, customerId);
        break;
      }
      case 'customer.subscription.updated': {
        const sub = event.data.object as Stripe.Subscription;
        const userId = sub.metadata?.user_id;
        if (!userId) break;
        const periodEnd = sub.current_period_end ? new Date(sub.current_period_end * 1000).toISOString() : null;
        const status = sub.status;
        if (status === 'active' || status === 'trialing') {
          await setPremium(userId, periodEnd, sub.customer as string);
        } else {
          await setFree(userId);
        }
        break;
      }
      case 'customer.subscription.deleted': {
        const sub = event.data.object as Stripe.Subscription;
        const userId = sub.metadata?.user_id;
        if (userId) await setFree(userId);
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
