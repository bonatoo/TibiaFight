import { NextResponse } from 'next/server';
import Stripe from 'stripe';
import { createClient } from '@/lib/supabase/server';
import type { PremiumPointsPackageSku } from '@/lib/game/premium-store-catalog';
import { isPremiumPointsPackageSku, PREMIUM_POINTS_PACKAGES } from '@/lib/game/premium-store-catalog';

function stripePriceForPackage(sku: PremiumPointsPackageSku): string | null {
  const envMap: Record<PremiumPointsPackageSku, string | undefined> = {
    PP_100: process.env.STRIPE_PRICE_PP_100,
    PP_250: process.env.STRIPE_PRICE_PP_250,
    PP_600: process.env.STRIPE_PRICE_PP_600,
    PP_1200: process.env.STRIPE_PRICE_PP_1200,
  };
  const id = envMap[sku];
  return id && id.length > 0 ? id : null;
}

export async function POST(req: Request) {
  const secret = process.env.STRIPE_SECRET_KEY;
  if (!secret) {
    return NextResponse.json({ error: 'Stripe is not configured (STRIPE_SECRET_KEY).' }, { status: 503 });
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });

  const body = (await req.json().catch(() => null)) as { pp_package?: string } | null;
  const pkg = body?.pp_package;
  if (!pkg || !isPremiumPointsPackageSku(pkg)) {
    return NextResponse.json(
      { error: `Invalid package. Expected one of: ${PREMIUM_POINTS_PACKAGES.join(', ')}` },
      { status: 400 },
    );
  }

  const priceId = stripePriceForPackage(pkg);
  if (!priceId) {
    return NextResponse.json({ error: `Missing Stripe Price env for ${pkg}` }, { status: 503 });
  }

  const origin =
    req.headers.get('origin') ?? process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000';

  const stripe = new Stripe(secret);

  const meta = {
    supabase_user_id: user.id,
    pp_package: pkg,
    checkout_kind: 'premium_points',
  };

  try {
    const session = await stripe.checkout.sessions.create({
      mode: 'payment',
      line_items: [{ price: priceId, quantity: 1 }],
      success_url: `${origin}/premium?checkout=success`,
      cancel_url: `${origin}/premium?checkout=cancel`,
      metadata: meta,
    });

    return NextResponse.json({ url: session.url });
  } catch (err) {
    if (err instanceof Stripe.errors.StripeInvalidRequestError) {
      console.error('[stripe-checkout] invalid request', {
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
      console.error('[stripe-checkout] stripe error', {
        code: err.code,
        type: err.type,
        requestId: 'requestId' in err ? (err as { requestId?: string }).requestId : undefined,
      });
      return NextResponse.json({ error: 'Payment provider unavailable. Try again shortly.' }, { status: 503 });
    }
    console.error('[stripe-checkout] unexpected error', err);
    return NextResponse.json({ error: 'Checkout could not be started.' }, { status: 502 });
  }
}
