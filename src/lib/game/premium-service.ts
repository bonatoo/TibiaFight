import 'server-only';

import type { SupabaseClient } from '@supabase/supabase-js';
import type { PremiumLootBoostFlags } from './premium-multipliers';

export interface PremiumEntitlementsRow {
  user_id: string;
  premium_expires_at: string | null;
  stripe_customer_id: string | null;
  paypal_subscription_id: string | null;
  auto_loot_filter: unknown | null;
}

export interface PremiumBoostTimerRow {
  user_id: string;
  boost_sku: string;
  expires_at: string;
}

export function isPremiumActiveAt(expiresAt: string | null | undefined, now: Date = new Date()): boolean {
  if (!expiresAt) return false;
  const t = Date.parse(expiresAt);
  return Number.isFinite(t) && t > now.getTime();
}

export async function loadProfilePremiumCommerce(
  client: SupabaseClient,
  userId: string,
): Promise<{ premium_points: number; premium_depot_bonus_rows: number }> {
  const { data } = await client
    .from('profiles')
    .select('premium_points, premium_depot_bonus_rows')
    .eq('id', userId)
    .maybeSingle();
  const row = data as { premium_points?: number | null; premium_depot_bonus_rows?: number | null } | null;
  return {
    premium_points: row?.premium_points ?? 0,
    premium_depot_bonus_rows: row?.premium_depot_bonus_rows ?? 0,
  };
}

/** Loads entitlement row + active boosts for hunt/economy hooks (service or user client). */
export async function loadPremiumContext(
  client: SupabaseClient,
  userId: string,
  now: Date = new Date(),
): Promise<{
  entitlements: PremiumEntitlementsRow | null;
  boosts: PremiumBoostTimerRow[];
}> {
  const [{ data: ent }, { data: boosts }] = await Promise.all([
    client.from('premium_entitlements').select('*').eq('user_id', userId).maybeSingle(),
    client.from('premium_boost_timers').select('*').eq('user_id', userId),
  ]);

  const boostRows = ((boosts ?? []) as PremiumBoostTimerRow[]).filter(
    (b) => Date.parse(b.expires_at) > now.getTime(),
  );

  return {
    entitlements: (ent as PremiumEntitlementsRow | null) ?? null,
    boosts: boostRows,
  };
}

export function boostSkuActive(boosts: PremiumBoostTimerRow[], sku: string, now: Date = new Date()): boolean {
  return boosts.some((b) => b.boost_sku === sku && Date.parse(b.expires_at) > now.getTime());
}

export function buildPremiumLootFlags(
  premiumExpiresAt: string | null | undefined,
  boosts: PremiumBoostTimerRow[],
  now: Date = new Date(),
): PremiumLootBoostFlags {
  const premiumActive = isPremiumActiveAt(premiumExpiresAt, now);
  return {
    premiumActive,
    boostXp7dActive: boostSkuActive(boosts, 'BOOST_XP_7D', now),
    boostLoot7dActive: boostSkuActive(boosts, 'BOOST_LOOT_7D', now),
  };
}

/** Hunt cooldown decay per combat round — faster decay ⇒ shorter waits (plan P05). PvE hunt only. */
export const PREMIUM_HUNT_COOLDOWN_DECAY_MULT = 1.25;

export function huntCooldownDecayMultiplier(premiumActive: boolean): number {
  return premiumActive ? PREMIUM_HUNT_COOLDOWN_DECAY_MULT : 1;
}
