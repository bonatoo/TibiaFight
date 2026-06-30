import 'server-only';

import type { SupabaseClient } from '@supabase/supabase-js';
import type { PremiumSku } from './premium-catalog';
import { PREMIUM_SKUS } from './premium-catalog';
import { skuBoostDurationHours, skuPremiumDays } from './premium-catalog';
import type { PremiumStoreSku } from './premium-store-catalog';
import { cosmeticIdForUnlockSku } from './premium-store-catalog';
import { expForLevel, maxHp, maxMana, type Vocation } from '@/lib/tibia/vocations';

/** Extend Premium Account expiry by whole days from current entitlement end or now (whichever is later). */
export async function extendPremiumDays(
  service: SupabaseClient,
  userId: string,
  days: number,
  stripeCustomerId?: string | null,
): Promise<void> {
  const { data: existing } = await service.from('premium_entitlements').select('*').eq('user_id', userId).maybeSingle();
  const ex = existing as {
    premium_expires_at?: string | null;
    stripe_customer_id?: string | null;
    paypal_subscription_id?: string | null;
    auto_loot_filter?: unknown;
  } | null;

  const curEnd = ex?.premium_expires_at ? Date.parse(ex.premium_expires_at) : NaN;
  const baseMs = Number.isFinite(curEnd) ? Math.max(Date.now(), curEnd) : Date.now();
  const next = new Date(baseMs + days * 86400000).toISOString();

  await service.from('premium_entitlements').upsert(
    {
      user_id: userId,
      premium_expires_at: next,
      stripe_customer_id: stripeCustomerId ?? ex?.stripe_customer_id ?? null,
      paypal_subscription_id: ex?.paypal_subscription_id ?? null,
      auto_loot_filter: ex?.auto_loot_filter ?? null,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'user_id' },
  );
}

export async function upsertBoostTimer(
  service: SupabaseClient,
  userId: string,
  sku: string,
  durationHours: number,
): Promise<void> {
  const { data } = await service
    .from('premium_boost_timers')
    .select('expires_at')
    .eq('user_id', userId)
    .eq('boost_sku', sku)
    .maybeSingle();
  const row = data as { expires_at: string } | null;
  const curEnd = row?.expires_at ? Date.parse(row.expires_at) : NaN;
  const baseMs = Number.isFinite(curEnd) ? Math.max(Date.now(), curEnd) : Date.now();
  const next = new Date(baseMs + durationHours * 3600000).toISOString();
  await service.from('premium_boost_timers').upsert(
    {
      user_id: userId,
      boost_sku: sku,
      expires_at: next,
    },
    { onConflict: 'user_id,boost_sku' },
  );
}

/** Instant level +1 once per character (max level 50). */
export async function applyPaidLevelBoostOnce(
  service: SupabaseClient,
  characterId: string,
): Promise<{ ok: true } | { error: string }> {
  const { data: ch } = await service.from('characters').select('*').eq('id', characterId).maybeSingle();
  if (!ch) return { error: 'Character not found.' };
  const c = ch as { level: number; vocation: string; experience: number };
  if (c.level >= 50) return { error: 'Character already at max level for boost.' };

  const { data: ent } = await service
    .from('character_entitlements')
    .select('premium_level_boost_used_at')
    .eq('character_id', characterId)
    .maybeSingle();
  const used = ent as { premium_level_boost_used_at: string | null } | null;
  if (used?.premium_level_boost_used_at) return { error: 'Level boost already used on this character.' };

  const voc = c.vocation as Vocation;
  const newLevel = Math.min(50, c.level + 1);
  const newExp = Math.max(c.experience, expForLevel(newLevel));

  await service
    .from('characters')
    .update({
      level: newLevel,
      experience: newExp,
      hp_current: maxHp(voc, newLevel),
      mana_current: maxMana(voc, newLevel),
      updated_at: new Date().toISOString(),
    })
    .eq('id', characterId);

  await service.from('character_entitlements').upsert(
    {
      character_id: characterId,
      premium_level_boost_used_at: new Date().toISOString(),
    },
    { onConflict: 'character_id' },
  );

  return { ok: true };
}

async function addDepotBonusRows(
  service: SupabaseClient,
  userId: string,
  delta: number,
): Promise<{ ok: true } | { error: string }> {
  if (delta <= 0) return { error: 'Invalid depot bonus.' };
  const { data: row, error: selErr } = await service
    .from('profiles')
    .select('premium_depot_bonus_rows')
    .eq('id', userId)
    .maybeSingle();
  if (selErr || !row) return { error: 'Profile not found.' };
  const cur = (row as { premium_depot_bonus_rows?: number | null }).premium_depot_bonus_rows ?? 0;
  const { error: upErr } = await service
    .from('profiles')
    .update({ premium_depot_bonus_rows: cur + delta })
    .eq('id', userId);
  if (upErr) return { error: 'Could not extend depot.' };
  return { ok: true };
}

/** Grants an in-game Premium Store purchase (already paid with PP). */
export async function fulfillPremiumStoreSku(
  service: SupabaseClient,
  userId: string,
  sku: PremiumStoreSku,
  opts?: { characterId?: string | null },
): Promise<{ ok: true } | { error: string }> {
  if (sku === 'DEPOT_PLUS_100_ROWS') {
    return addDepotBonusRows(service, userId, 100);
  }

  const cosmeticId = cosmeticIdForUnlockSku(sku);
  if (cosmeticId) {
    const { error } = await service.from('premium_cosmetic_unlocks').upsert(
      { user_id: userId, cosmetic_id: cosmeticId },
      { onConflict: 'user_id,cosmetic_id' },
    );
    if (error) return { error: 'Could not unlock cosmetic.' };
    return { ok: true };
  }

  if ((PREMIUM_SKUS as readonly string[]).includes(sku)) {
    return fulfillPremiumSku(service, userId, sku as PremiumSku, {
      stripeCustomerId: null,
      characterId: opts?.characterId ?? null,
    });
  }

  return { error: 'Unknown store SKU.' };
}

export async function fulfillPremiumSku(
  service: SupabaseClient,
  userId: string,
  sku: PremiumSku,
  opts?: { stripeCustomerId?: string | null; characterId?: string | null },
): Promise<{ ok: true } | { error: string }> {
  const days = skuPremiumDays(sku);
  if (days != null) {
    await extendPremiumDays(service, userId, days, opts?.stripeCustomerId);
    return { ok: true };
  }

  const boostH = skuBoostDurationHours(sku);
  if (boostH != null) {
    await upsertBoostTimer(service, userId, sku, boostH);
    return { ok: true };
  }

  if (sku === 'BOOST_LEVEL_ONCE') {
    const cid = opts?.characterId;
    if (!cid) return { error: 'character_id required for level boost.' };
    const { data: owner } = await service.from('characters').select('user_id').eq('id', cid).maybeSingle();
    const row = owner as { user_id: string } | null;
    if (!row || row.user_id !== userId) return { error: 'Character does not belong to buyer.' };
    return applyPaidLevelBoostOnce(service, cid);
  }

  return { error: 'Unknown SKU.' };
}
