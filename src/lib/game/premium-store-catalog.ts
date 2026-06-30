import { PREMIUM_SKUS } from './premium-catalog';

/** Stripe checkout: real-money packages that credit Premium Points (PP). */
export const PREMIUM_POINTS_PACKAGES = ['PP_100', 'PP_250', 'PP_600', 'PP_1200'] as const;
export type PremiumPointsPackageSku = (typeof PREMIUM_POINTS_PACKAGES)[number];

export function pointsGrantedForPackage(sku: PremiumPointsPackageSku): number {
  switch (sku) {
    case 'PP_100':
      return 100;
    case 'PP_250':
      return 250;
    case 'PP_600':
      return 600;
    case 'PP_1200':
      return 1200;
  }
}

export const COSMETIC_UNLOCK_SKUS = [
  'UNLOCK_OUTFIT_GOLDEN_KNIGHT',
  'UNLOCK_OUTFIT_ROYAL_DRAGON_SLAYER',
  'UNLOCK_MOUNT_GOLDEN_DRAGON',
  'UNLOCK_MOUNT_SHADOW_PEGASUS',
  'UNLOCK_MOUNT_ROYAL_WAR_HORSE',
] as const;
export type CosmeticUnlockSku = (typeof COSMETIC_UNLOCK_SKUS)[number];

export const DEPOT_STORE_SKUS = ['DEPOT_PLUS_100_ROWS'] as const;
export type DepotStoreSku = (typeof DEPOT_STORE_SKUS)[number];

/** Anything purchasable inside the game with Premium Points (after topping up via Stripe). */
export const PREMIUM_STORE_SKUS = [...PREMIUM_SKUS, ...DEPOT_STORE_SKUS, ...COSMETIC_UNLOCK_SKUS] as const;
export type PremiumStoreSku = (typeof PREMIUM_STORE_SKUS)[number];

export function isPremiumStoreSku(s: string): s is PremiumStoreSku {
  return (PREMIUM_STORE_SKUS as readonly string[]).includes(s);
}

export function isPremiumPointsPackageSku(s: string): s is PremiumPointsPackageSku {
  return (PREMIUM_POINTS_PACKAGES as readonly string[]).includes(s);
}

export const PREMIUM_POINTS_PACKAGE_UI: Record<
  PremiumPointsPackageSku,
  { eurLabel: string; subtitle?: string }
> = {
  PP_100: { eurLabel: '€4.99' },
  PP_250: { eurLabel: '€9.99', subtitle: 'Bonus pack' },
  PP_600: { eurLabel: '€19.99', subtitle: 'Best value' },
  PP_1200: { eurLabel: '€34.99' },
};

export function cosmeticIdForUnlockSku(sku: PremiumStoreSku): string | null {
  switch (sku) {
    case 'UNLOCK_OUTFIT_GOLDEN_KNIGHT':
      return 'outfit_golden_knight';
    case 'UNLOCK_OUTFIT_ROYAL_DRAGON_SLAYER':
      return 'outfit_royal_dragon_slayer';
    case 'UNLOCK_MOUNT_GOLDEN_DRAGON':
      return 'mount_golden_dragon';
    case 'UNLOCK_MOUNT_SHADOW_PEGASUS':
      return 'mount_shadow_pegasus';
    case 'UNLOCK_MOUNT_ROYAL_WAR_HORSE':
      return 'mount_royal_war_horse';
    default:
      return null;
  }
}

export function isCosmeticUnlockSku(sku: PremiumStoreSku): sku is CosmeticUnlockSku {
  return (COSMETIC_UNLOCK_SKUS as readonly string[]).includes(sku as CosmeticUnlockSku);
}

/** PP prices for in-game Premium Store (grant SKUs + depot / cosmetics unlocks). */
export const PREMIUM_STORE_PP_COST: Record<PremiumStoreSku, number> = {
  PREM_1M: 250,
  PREM_3M: 650,
  PREM_6M: 1150,
  BOOST_XP_7D: 70,
  BOOST_LOOT_7D: 50,
  BOOST_LEVEL_ONCE: 220,
  DEPOT_PLUS_100_ROWS: 100,
  UNLOCK_OUTFIT_GOLDEN_KNIGHT: 180,
  UNLOCK_OUTFIT_ROYAL_DRAGON_SLAYER: 200,
  UNLOCK_MOUNT_GOLDEN_DRAGON: 250,
  UNLOCK_MOUNT_SHADOW_PEGASUS: 220,
  UNLOCK_MOUNT_ROYAL_WAR_HORSE: 190,
};
