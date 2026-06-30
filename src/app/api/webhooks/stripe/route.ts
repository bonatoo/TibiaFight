import { NextResponse } from 'next/server';
import Stripe from 'stripe';
import { createServiceClient } from '@/lib/supabase/server';
import type { PremiumSku } from '@/lib/game/premium-catalog';
import { isLegacySubscriptionSku } from '@/lib/game/premium-catalog';
import { fulfillPremiumPointsStripeSession } from '@/lib/game/premium-points-stripe';
import { fulfillPremiumSku } from '@/lib/game/premium-stripe-grants';
import { isPremiumPointsPackageSku } from '@/lib/game/premium-store-catalog';

export const runtime = 'nodejs';

export async function POST(req: Request) {
  const secret = process.env.STRIPE_SECRET_KEY;
  const whSecret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret || !whSecret) {
    return NextResponse.json({ error: 'Stripe webhook not configured' }, { status: 503 });
  }

  const sig = req.headers.get('stripe-signature');
  if (!sig) return NextResponse.json({ error: 'Missing signature' }, { status: 400 });

  const raw = await req.text();
  const stripe = new Stripe(secret);

  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(raw, sig, whSecret);
  } catch (err) {
    console.warn('[stripe-webhook] signature verification failed', err instanceof Error ? err.message : String(err));
    return NextResponse.json({ error: 'Invalid signature' }, { status: 400 });
  }

  const service = createServiceClient();

  if (event.type === 'checkout.session.completed') {
    const session = event.data.object as Stripe.Checkout.Session;
    /** Legacy subscriptions extend Premium via `invoice.payment_succeeded` (incl. first invoice). */
    if (session.mode === 'subscription') {
      return NextResponse.json({ received: true });
    }
    if (session.payment_status !== 'paid') {
      return NextResponse.json({ received: true });
    }
    const userId = session.metadata?.supabase_user_id;
    const kind = session.metadata?.checkout_kind;
    const pkg = session.metadata?.pp_package;
    if (kind !== 'premium_points' || !userId || !pkg || !isPremiumPointsPackageSku(pkg)) {
      console.warn('stripe webhook: not a premium-points checkout', session.id);
      return NextResponse.json({ received: true });
    }

    const res = await fulfillPremiumPointsStripeSession(service, {
      sessionId: session.id,
      userId,
      packageSku: pkg,
    });
    if ('error' in res) {
      console.error('stripe PP fulfillment failed', res.error, session.id);
      return NextResponse.json({ error: res.error }, { status: 500 });
    }
  }

  if (event.type === 'invoice.payment_succeeded') {
    const invoice = event.data.object as Stripe.Invoice;
    const subRef = (invoice as unknown as { subscription?: string | Stripe.Subscription | null }).subscription;
    if (!subRef || invoice.status !== 'paid') {
      return NextResponse.json({ received: true });
    }
    const subId = typeof subRef === 'string' ? subRef : subRef.id;
    const sub = await stripe.subscriptions.retrieve(subId);
    if (sub.metadata?.checkout_kind !== 'legacy_subscription') {
      return NextResponse.json({ received: true });
    }
    const userId = sub.metadata?.supabase_user_id;
    const sku = sub.metadata?.sku;
    if (!userId || !sku || !isLegacySubscriptionSku(sku)) {
      return NextResponse.json({ received: true });
    }
    const cust =
      typeof invoice.customer === 'string' ? invoice.customer : invoice.customer?.id ?? null;
    const res = await fulfillPremiumSku(service, userId, sku as PremiumSku, { stripeCustomerId: cust });
    if ('error' in res) {
      console.error('stripe legacy subscription fulfillment failed', res.error, invoice.id);
      return NextResponse.json({ error: res.error }, { status: 500 });
    }
  }

  return NextResponse.json({ received: true });
}
