/**
 * Ceilings for "Profit (est.)" on hunt cards (post-7.4 scale in estimateHuntRates).
 * Does not affect base exp/h, your exp/h, or live hunt simulation (rollGold in hunting-simulator).
 */

export type ProfitCapPlace = {
  id: string;
  recommendedMinLevel: number;
  recommendedMaxLevel: number;
  dangerLevel: number;
};

/**
 * Per-place max gp/h (display). Values are final targets after SEVEN4_PROFIT_ESTIMATE_SCALE
 * in estimateHuntRates. Complete map for all seeded `hunting_places` ids.
 */
export const PLACE_PROFIT_CAP_BY_ID: Record<string, number> = {
  // Carlin
  rotworm_caves: 900,
  amazon_tower_carlin: 2_400,
  ghostlands_carlin: 2_500,
  femor_hills_carlin: 2_400,
  // Thais
  ancient_temple_thais: 2_200,
  ancient_temple_thais_medium: 3_200,
  ancient_temple_thais_hard: 7_500,
  cyclops_sternum_thais: 2_400,
  orc_fortress: 5_500,
  troll_caves_thais: 450,
  small_dragon_thais: 6_500,
  // Venore
  amazon_camp: 2_800,
  swamp_trolls_venore: 1_100,
  crocodile_hunt_venore: 4_000,
  venore_dragon_cave: 6_500,
  elf_scout_venore: 5_000,
  shadowthorn_venore: 6_000,
  // Ab'Dendriel
  slime_cave_abd: 1_000,
  elvenbane_abd: 10_000,
  bug_caves_abd: 1_200,
  femor_hills_abd: 2_400,
  // Edron
  edron_troll_cave: 1_200,
  edron_orc_cave: 4_600,
  cyclops_camp: 2_400,
  hero_cave: 11_000,
  dragon_lair_edron: 6_500,
  goblin_cave_edron: 2_200,
  // Other
  dwarf_mines: 2_400,
  tarantula_caves: 9_000,
  dragon_lair: 6_500,
  dragon_lord_lair: 8_000,
  demon_room: 28_000,
  // Classic 7.4 spot ids
  thais_troll_rotworms: 1_000,
  venore_rotworms_swamp_trolls: 1_000,
  venore_shadowthorn_elves: 7_000,
  venore_dragon_lair_vdl: 7_200,
  venore_orc_fortress_deep: 5_000,
  carlin_amazon_camp: 2_500,
  carlin_dragon_lair: 7_200,
  fibula_dragon_lair: 7_500,
  edron_troll_cave_classic: 1_000,
  edron_rotworms_cyclops: 2_000,
  edron_dragon_lair_edl: 6_500,
  edron_hero_cave_classic: 10_000,
  darashia_rotworm_caves: 1_000,
  darashia_larva_caves: 6_000,
  darashia_dragon_lair: 6_500,
};

/**
 * Fallback when a place id is not in the map. Conservative 7.4-style maxima by level and danger.
 */
export function defaultProfitCap(place: ProfitCapPlace): number {
  const max = place.recommendedMaxLevel;
  const d = place.dangerLevel;
  if (max >= 999) return 20_000 + d * 1_200;
  if (max >= 100) return 10_000 + d * 1_200;
  if (max >= 90) return 8_000 + d * 800;
  if (max >= 75) return 5_000 + d * 1_200;
  if (max >= 60) return 2_200 + d * 1_200;
  if (max >= 50) return 1_200 + d * 1_200;
  if (max >= 40) return 1_200 + d * 1_200;
  if (max >= 28) return 1_200 + d * 200;
  if (max >= 22) return 900 + d * 150;
  return 800 + d * 100;
}

export function getProfitCapForPlace(place: ProfitCapPlace): number {
  const cap = PLACE_PROFIT_CAP_BY_ID[place.id];
  if (cap !== undefined) return cap;
  return defaultProfitCap(place);
}
