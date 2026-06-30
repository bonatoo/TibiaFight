import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import {
  boostSkuActive,
  isPremiumActiveAt,
  loadPremiumContext,
  loadProfilePremiumCommerce,
} from '@/lib/game/premium-service';
import { rateLimit } from '@/lib/server/rate-limit';

export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });

  const rl = rateLimit(`premium-status:${user.id}`, 60, 60_000);
  if (!rl.ok) {
    return NextResponse.json(
      { error: 'Too many requests' },
      { status: 429, headers: { 'Retry-After': String(rl.retryAfterSec) } },
    );
  }
  const now = new Date();
  const [{ entitlements, boosts }, profileCommerce] = await Promise.all([
    loadPremiumContext(supabase, user.id, now),
    loadProfilePremiumCommerce(supabase, user.id),
  ]);
  const expiresAt = entitlements?.premium_expires_at ?? null;
  const premiumActive = isPremiumActiveAt(expiresAt, now);

  let msRemaining: number | null = null;
  if (expiresAt) {
    const t = Date.parse(expiresAt);
    if (Number.isFinite(t)) msRemaining = Math.max(0, t - now.getTime());
  }

  return NextResponse.json({
    premium_points: profileCommerce.premium_points,
    premium_depot_bonus_rows: profileCommerce.premium_depot_bonus_rows,
    premium_active: premiumActive,
    premium_expires_at: expiresAt,
    ms_remaining: msRemaining,
    boosts: {
      xp_7d: boostSkuActive(boosts, 'BOOST_XP_7D', now),
      loot_7d: boostSkuActive(boosts, 'BOOST_LOOT_7D', now),
    },
    auto_loot_filter: entitlements?.auto_loot_filter ?? null,
    has_stripe_customer: !!entitlements?.stripe_customer_id,
  });
}
