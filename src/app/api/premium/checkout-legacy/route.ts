import { NextResponse } from 'next/server';
import Stripe from 'stripe';
import { createClient } from '@/lib/supabase/server';
import type { LegacySubscriptionSku } from '@/lib/game/premium-catalog';
import { isLegacySubscriptionSku, LEGACY_SUBSCRIPTION_SKUS } from '@/lib/game/premium-catalog';

function stripePriceForLegacySku(sku: LegacySubscriptionSku): string | null {
  const envMap: Record<LegacySubscriptionSku, string | undefined> = {
    PREM_1M: process.env.STRIPE_PRICE_PREM_1M,
    PREM_3M: process.env.STRIPE_PRICE_PREM_3M,
    PREM_6M: process.env.STRIPE_PRICE_PREM_6M,
  };
  const id = envMap[sku];
  return id && id.length > 0 ? id : null;
}

export async function POST(req: Request) {
  if (process.env.LEGACY_STRIPE_PREMIUM_ENABLED !== 'true') {
    return NextResponse.json({ error: 'Legacy Stripe subscriptions are disabled.' }, { status: 404 });
  }

  const secret = process.env.STRIPE_SECRET_KEY;
  if (!secret) {
    return NextResponse.json({ error: 'Stripe is not configured (STRIPE_SECRET_KEY).' }, { status: 503 });
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });

  const body = (await req.json().catch(() => null)) as { sku?: string } | null;
  const sku = body?.sku;
  if (!sku || !isLegacySubscriptionSku(sku)) {
    return NextResponse.json(
      { error: `Invalid sku. Expected one of: ${LEGACY_SUBSCRIPTION_SKUS.join(', ')}` },
      { status: 400 },
    );
  }

  const priceId = stripePriceForLegacySku(sku);
  if (!priceId) {
    return NextResponse.json({ error: `Missing Stripe Price env for ${sku}` }, { status: 503 });
  }

  const origin =
    req.headers.get('origin') ?? process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000';

  const stripe = new Stripe(secret);

  const meta = {
    supabase_user_id: user.id,
    sku,
    checkout_kind: 'legacy_subscription',
  };

  try {
    const session = await stripe.checkout.sessions.create({
      mode: 'subscription',
      line_items: [{ price: priceId, quantity: 1 }],
      success_url: `${origin}/premium?checkout=success`,
      cancel_url: `${origin}/premium?checkout=cancel`,
      metadata: meta,
      subscription_data: {
        metadata: {
          supabase_user_id: user.id,
          sku,
          checkout_kind: 'legacy_subscription',
        },
      },
    });

    return NextResponse.json({ url: session.url });
  } catch (err) {
    if (err instanceof Stripe.errors.StripeInvalidRequestError) {
      console.error('[stripe-checkout-legacy] invalid request', {
        code: err.code,
        type: err.type,
        message: err.message,
      });
      return NextResponse.json(
        { error: 'Checkout could not be started. Check Stripe Price configuration.' },
        { status: 422 },
      );
    }
    if (err instanceof Stripe.errors.StripeError) {
      console.error('[stripe-checkout-legacy] stripe error', err);
      return NextResponse.json({ error: 'Payment provider unavailable. Try again shortly.' }, { status: 503 });
    }
    console.error('[stripe-checkout-legacy] unexpected error', err);
    return NextResponse.json({ error: 'Checkout could not be started.' }, { status: 502 });
  }
}
