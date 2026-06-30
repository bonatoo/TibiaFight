import { NextResponse } from 'next/server';
import { createClient, createServiceClient } from '@/lib/supabase/server';
import { getCharacterByUserId } from '@/lib/game/character-service';
import { fulfillPremiumStoreSku } from '@/lib/game/premium-stripe-grants';
import {
  cosmeticIdForUnlockSku,
  isPremiumStoreSku,
  PREMIUM_STORE_PP_COST,
  type PremiumStoreSku,
} from '@/lib/game/premium-store-catalog';
import { rateLimit } from '@/lib/server/rate-limit';
import {
  appendPremiumPointsLedger,
  LEDGER_KIND_REFUND,
  LEDGER_KIND_STORE_PURCHASE,
  ledgerLineRefund,
  ledgerLineStorePurchase,
} from '@/lib/game/premium-points-ledger';

export async function POST(req: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });

  const rl = rateLimit(`premium-spend:${user.id}`, 40, 60_000);
  if (!rl.ok) {
    return NextResponse.json(
      { error: 'Too many requests' },
      { status: 429, headers: { 'Retry-After': String(rl.retryAfterSec) } },
    );
  }

  const body = (await req.json().catch(() => null)) as {
    sku?: string;
    character_id?: string;
  } | null;
  const skuRaw = body?.sku;
  if (!skuRaw || !isPremiumStoreSku(skuRaw)) {
    return NextResponse.json({ error: 'Invalid store sku' }, { status: 400 });
  }
  const sku = skuRaw as PremiumStoreSku;
  const cost = PREMIUM_STORE_PP_COST[sku];

  if (sku === 'BOOST_LEVEL_ONCE') {
    const cid = body?.character_id;
    if (!cid) return NextResponse.json({ error: 'character_id required for level boost' }, { status: 400 });
    const ch = await getCharacterByUserId(supabase, user.id);
    if (!ch || ch.id !== cid) return NextResponse.json({ error: 'Character mismatch' }, { status: 400 });
  }

  const cosmeticId = cosmeticIdForUnlockSku(sku);
  if (cosmeticId) {
    const { data: existing } = await supabase
      .from('premium_cosmetic_unlocks')
      .select('cosmetic_id')
      .eq('user_id', user.id)
      .eq('cosmetic_id', cosmeticId)
      .maybeSingle();
    if (existing) {
      return NextResponse.json({ error: 'Already unlocked.' }, { status: 400 });
    }
  }

  const { data: spendRaw, error: spendErr } = await supabase.rpc('try_spend_premium_points', {
    p_user_id: user.id,
    p_cost: cost,
  });
  if (spendErr) {
    console.error('[premium-spend] rpc error', spendErr);
    return NextResponse.json({ error: 'Could not spend Premium Points.' }, { status: 500 });
  }

  const spendResult = spendRaw as { ok?: boolean; balance?: number; error?: string } | null;
  if (!spendResult?.ok) {
    const code = spendResult?.error === 'insufficient' ? 402 : 400;
    const bal = Number(spendResult?.balance ?? 0);
    const needMorePp =
      spendResult?.error === 'insufficient' ? Math.max(0, cost - bal) : undefined;
    return NextResponse.json(
      {
        error:
          spendResult?.error === 'insufficient'
            ? needMorePp != null && needMorePp > 0
              ? `Not enough Premium Points. You need ${needMorePp} more PP.`
              : 'Not enough Premium Points.'
            : spendResult?.error ?? 'Could not spend Premium Points.',
        premium_points: spendResult?.balance ?? null,
        need_more_pp: needMorePp,
      },
      { status: code },
    );
  }

  const service = createServiceClient();
  const grant = await fulfillPremiumStoreSku(service, user.id, sku, {
    characterId: body?.character_id ?? null,
  });

  if ('error' in grant) {
    const { data: refundRaw, error: refundErr } = await service.rpc('credit_premium_points_service', {
      p_user_id: user.id,
      p_delta: cost,
    });
    if (refundErr) {
      console.error('[premium-spend] refund failed after grant error', refundErr, grant.error);
      return NextResponse.json({ error: grant.error }, { status: 409 });
    }
    const refund = refundRaw as { ok?: boolean; balance?: number } | null;
    if (refund?.ok) {
      await appendPremiumPointsLedger(service, {
        userId: user.id,
        delta: cost,
        description: ledgerLineRefund(cost),
        kind: LEDGER_KIND_REFUND,
      });
    }
    return NextResponse.json(
      {
        error: grant.error,
        premium_points: refund?.balance ?? spendResult.balance,
        refunded: !!refund?.ok,
      },
      { status: 409 },
    );
  }

  await appendPremiumPointsLedger(service, {
    userId: user.id,
    delta: -cost,
    description: ledgerLineStorePurchase(cost, sku),
    kind: LEDGER_KIND_STORE_PURCHASE,
  });

  return NextResponse.json({
    ok: true,
    premium_points: spendResult.balance,
    sku,
  });
}
