import type {
  PremiumMountId,
  PremiumOutfitId,
  PremiumTitleId,
} from '@/lib/game/premium-cosmetics';

/** Player-facing labels for premium cosmetics (UI only). */
export const PREMIUM_TITLE_LABELS: Record<PremiumTitleId, string> = {
  title_knight_golden_seal: 'Knight of the Golden Seal',
  title_slayer_ancient_wyrm: 'Slayer of the Ancient Wyrm',
  title_bearer_violet_flame: 'Bearer of the Violet Flame',
  title_champion_darashia: 'Champion of Darashia',
  title_keeper_edron_secrets: 'Keeper of Edron’s Secrets',
  title_shadowbane_vanguard: 'Shadowbane Vanguard',
  title_royal_arena_duelist: 'Royal Arena Duelist',
  title_dragonblood_veteran: 'Dragonblood Veteran',
  title_warden_deep_roads: 'Warden of the Deep Roads',
  title_hand_twin_moons: 'Hand of the Twin Moons',
};

export const PREMIUM_OUTFIT_LABELS: Record<PremiumOutfitId, string> = {
  outfit_golden_knight: 'Golden Knight',
  outfit_royal_dragon_slayer: 'Royal Dragon Slayer',
};

export const PREMIUM_MOUNT_LABELS: Record<PremiumMountId, string> = {
  mount_golden_dragon: 'Golden Dragon',
  mount_shadow_pegasus: 'Shadow Pegasus',
  mount_royal_war_horse: 'Royal War Horse',
};

export function premiumTitleLabel(id: string | null | undefined): string | null {
  if (!id || !(id in PREMIUM_TITLE_LABELS)) return null;
  return PREMIUM_TITLE_LABELS[id as PremiumTitleId];
}

export function premiumOutfitLabel(id: string | null | undefined): string | null {
  if (!id || !(id in PREMIUM_OUTFIT_LABELS)) return null;
  return PREMIUM_OUTFIT_LABELS[id as PremiumOutfitId];
}

export function premiumMountLabel(id: string | null | undefined): string | null {
  if (!id || !(id in PREMIUM_MOUNT_LABELS)) return null;
  return PREMIUM_MOUNT_LABELS[id as PremiumMountId];
}
