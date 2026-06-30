/** Cosmetic IDs gated behind Premium Account — server validates equip APIs. */

export const PREMIUM_TITLE_IDS = [
  'title_knight_golden_seal',
  'title_slayer_ancient_wyrm',
  'title_bearer_violet_flame',
  'title_champion_darashia',
  'title_keeper_edron_secrets',
  'title_shadowbane_vanguard',
  'title_royal_arena_duelist',
  'title_dragonblood_veteran',
  'title_warden_deep_roads',
  'title_hand_twin_moons',
] as const;

export type PremiumTitleId = (typeof PREMIUM_TITLE_IDS)[number];

export const PREMIUM_OUTFIT_IDS = ['outfit_golden_knight', 'outfit_royal_dragon_slayer'] as const;
export type PremiumOutfitId = (typeof PREMIUM_OUTFIT_IDS)[number];

export const PREMIUM_MOUNT_IDS = ['mount_golden_dragon', 'mount_shadow_pegasus', 'mount_royal_war_horse'] as const;
export type PremiumMountId = (typeof PREMIUM_MOUNT_IDS)[number];

export const PREMIUM_NAME_GLOWS = ['gold', 'purple'] as const;
export type PremiumNameGlow = (typeof PREMIUM_NAME_GLOWS)[number];

export function isPremiumTitle(id: string | null | undefined): id is PremiumTitleId {
  return !!id && (PREMIUM_TITLE_IDS as readonly string[]).includes(id);
}

export function isPremiumOutfit(id: string | null | undefined): id is PremiumOutfitId {
  return !!id && (PREMIUM_OUTFIT_IDS as readonly string[]).includes(id);
}

export function isPremiumMount(id: string | null | undefined): id is PremiumMountId {
  return !!id && (PREMIUM_MOUNT_IDS as readonly string[]).includes(id);
}

export function isPremiumGlow(id: string | null | undefined): id is PremiumNameGlow {
  return !!id && (PREMIUM_NAME_GLOWS as readonly string[]).includes(id);
}
