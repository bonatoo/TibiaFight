import { NextResponse } from 'next/server';
import Stripe from 'stripe';
import { createClient } from '@/lib/supabase/server';
import { loadPremiumContext } from '@/lib/game/premium-service';

export async function POST(req: Request) {
  const secret = process.env.STRIPE_SECRET_KEY;
  if (!secret) {
    return NextResponse.json({ error: 'Stripe not configured' }, { status: 503 });
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });

  const { entitlements } = await loadPremiumContext(supabase, user.id);
  const customerId = entitlements?.stripe_customer_id;
  if (!customerId) {
    return NextResponse.json(
      {
        error:
          'No Stripe billing profile on file. Subscriptions are legacy — use Premium Points in the Premium Store.',
      },
      { status: 400 },
    );
  }

  const origin =
    req.headers.get('origin') ?? process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000';

  const stripe = new Stripe(secret);
  const portal = await stripe.billingPortal.sessions.create({
    customer: customerId,
    return_url: `${origin}/premium`,
  });

  return NextResponse.json({ url: portal.url });
}
