/**
 * Pure premium PvE multiplier math (plan §8).
 * PvP / arena must not call these paths for XP or loot.
 */

export const PREMIUM_XP_FLAT_BONUS = 0.5; // +50% while Premium active
export const BOOST_XP_FLAT_BONUS = 1.0; // +100% during BOOST_XP_7D
export const PREMIUM_LOOT_MULT = 1.25;
export const BOOST_LOOT_MULT = 1.5;
/** Hard cap on combined additive-style XP bonuses (premium flat + boost flat). */
export const MAX_EFFECTIVE_XP_FLAT_SUM = 1.5; // max +150% → ×2.5 base

export interface PremiumLootBoostFlags {
  premiumActive: boolean;
  boostXp7dActive: boolean;
  boostLoot7dActive: boolean;
}

/** Effective multiplier applied to per-kill monster.exp (floor afterwards). */
export function computePveXpMultiplier(flags: PremiumLootBoostFlags): number {
  let bonus = 0;
  if (flags.premiumActive) bonus += PREMIUM_XP_FLAT_BONUS;
  if (flags.boostXp7dActive) bonus += BOOST_XP_FLAT_BONUS;
  bonus = Math.min(bonus, MAX_EFFECTIVE_XP_FLAT_SUM);
  return 1 + bonus;
}

/** Multiplicative loot quantity / gold scaling after base rolls. */
export function computePveLootMultiplier(flags: PremiumLootBoostFlags): number {
  let m = 1;
  if (flags.premiumActive) m *= PREMIUM_LOOT_MULT;
  if (flags.boostLoot7dActive) m *= BOOST_LOOT_MULT;
  return m;
}

export function scaleLootQuantity(baseQty: number, lootMult: number): number {
  if (baseQty <= 0 || lootMult <= 0) return 0;
  return Math.max(0, Math.floor(baseQty * lootMult));
}

export function scaleGoldDrop(baseGold: number, lootMult: number): number {
  if (baseGold <= 0 || lootMult <= 0) return 0;
  return Math.max(0, Math.floor(baseGold * lootMult));
}
