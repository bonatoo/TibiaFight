import 'server-only';

import type { SupabaseClient } from '@supabase/supabase-js';
import { VOCATIONS, maxHp, maxMana, type Vocation } from '@/lib/tibia/vocations';
import type { CombatantInput } from '@/lib/tibia/combat';
import { getEffectiveItem, parseRarity, type ItemRarityData } from './item-rarity';

export interface CharacterRow {
  id: string;
  user_id: string;
  name: string;
  vocation: Vocation;
  level: number;
  experience: number;
  gold: number;
  hp_current: number;
  mana_current: number;
  skills: CombatantInput['skills'];
  skill_tries: Record<string, number>;
  wins: number;
  losses: number;
  is_ai: boolean;
  last_first_win_date: string | null;
  soul_points: number;
  last_soul_regen_at: string;
  updated_at?: string;
  last_rune_craft_at?: string | null;
  /** Food mana buff: regen MP/sec until this time (anywhere in game). */
  food_mana_regen_until?: string | null;
  food_mana_regen_per_sec?: number | null;
  last_food_mana_tick_at?: string | null;
  /** Premium cosmetics — gated server-side when Premium active */
  premium_cosmetic_title?: string | null;
  premium_name_glow?: string | null;
  premium_outfit_id?: string | null;
  premium_mount_id?: string | null;
}

export interface ItemRow {
  id: string;
  name: string;
  sprite_key: string | null;
  slot: string;
  type: string;
  atk: number;
  def: number;
  arm: number;
  range: number;
  level_req: number;
  vocation_req: string | null;
  price: number;
  description: string;
}

export interface InventoryRow {
  id: string;
  character_id: string;
  item_id: string;
  quantity: number;
  equipped_slot: string | null;
  rarity: ItemRarityData | null;
  item: ItemRow;
}

/** Safe storage row (not used by hunt/arena simulators). */
export interface DepotRow {
  id: string;
  character_id: string;
  item_id: string;
  quantity: number;
  acquired_at: string;
  rarity: ItemRarityData | null;
  item: ItemRow;
}

export async function getCharacterByUserId(supabase: SupabaseClient, userId: string): Promise<CharacterRow | null> {
  const { data } = await supabase.from('characters').select('*').eq('user_id', userId).maybeSingle();
  return (data as CharacterRow | null) ?? null;
}

export async function getInventory(supabase: SupabaseClient, characterId: string): Promise<InventoryRow[]> {
  const { data } = await supabase
    .from('inventory')
    .select('id, character_id, item_id, quantity, equipped_slot, rarity, item:items(*)')
    .eq('character_id', characterId);
  return ((data as unknown as InventoryRow[]) ?? []).map(normalizeInventoryRow);
}

export async function getItems(supabase: SupabaseClient): Promise<ItemRow[]> {
  const { data } = await supabase.from('items').select('*').order('level_req').order('price');
  return (data as ItemRow[]) ?? [];
}

export interface AggregatedEquipment {
  weaponAtk: number;
  weaponType: CombatantInput['equipment']['weaponType'];
  shieldDef: number;
  armor: number;
  wandMin?: number;
  wandMax?: number;
}

const WAND_RANGES: Record<string, [number, number]> = {
  wand_of_vortex: [8, 18],
  wand_of_dragonbreath: [13, 25],
  snakebite_rod: [8, 18],
  moonlight_rod: [13, 25],
};

const AXE_WEAPON_IDS = new Set([
  'sickle',
  'scythe',
  'hand_axe',
  'axe',
  'golden_sickle',
  'hatchet',
  'daramanian_axe',
  'orcish_axe',
  'battle_axe',
  'ripper_lance',
  'barbarian_axe',
  'dwarven_axe',
  'knight_axe',
  'obsidian_lance',
  'halberd',
  'double_axe',
]);

function weaponTypeForItem(item: ItemRow): AggregatedEquipment['weaponType'] {
  const typedWeapon = item.type as AggregatedEquipment['weaponType'];
  if (['sword', 'axe', 'club', 'distance', 'wand', 'rod'].includes(typedWeapon)) return typedWeapon;
  if (item.type === 'weapon' && AXE_WEAPON_IDS.has(item.id)) return 'axe';
  return 'fist';
}

export function aggregateEquipment(inventory: InventoryRow[]): AggregatedEquipment {
  const eq: AggregatedEquipment = { weaponAtk: 0, weaponType: 'fist', shieldDef: 0, armor: 0 };
  for (const inv of inventory) {
    if (!inv.equipped_slot) continue;
    const item = getEffectiveItem(inv.item, inv.rarity);
    if (item.slot === 'weapon') {
      eq.weaponAtk = item.atk;
      eq.weaponType = weaponTypeForItem(item);
      const range = WAND_RANGES[item.id];
      if (range) {
        eq.wandMin = range[0];
        eq.wandMax = range[1];
      }
    } else if (item.slot === 'shield') {
      eq.shieldDef += item.def;
    } else {
      eq.armor += item.arm;
    }
  }
  return eq;
}

function normalizeInventoryRow(row: InventoryRow): InventoryRow {
  return {
    ...row,
    rarity: parseRarity(row.rarity),
  };
}

export function buildCombatant(character: CharacterRow, inventory: InventoryRow[]): CombatantInput {
  const eq = aggregateEquipment(inventory);
  const healthPotions = inventory
    .filter((i) => i.item.id === 'strong_health_potion')
    .reduce((s, i) => s + i.quantity, 0);
  const manaPotions = inventory
    .filter((i) => i.item.id === 'strong_mana_potion')
    .reduce((s, i) => s + i.quantity, 0);
  const countRune = (id: string) =>
    inventory.filter((i) => i.item.id === id).reduce((s, i) => s + i.quantity, 0);
  return {
    id: character.id,
    name: character.name,
    vocation: character.vocation,
    level: character.level,
    hp: maxHp(character.vocation, character.level),
    mana: maxMana(character.vocation, character.level),
    skills: character.skills,
    equipment: eq,
    healthPotions,
    manaPotions,
    runes: {
      ih_rune: countRune('ih_rune'),
      uh_rune: countRune('uh_rune'),
      hmm_rune: countRune('hmm_rune'),
      sd_rune: countRune('sd_rune'),
      gfb_rune: countRune('gfb_rune'),
    },
  };
}

/**
 * Build a combatant for AI / characters without inventory rows.
 * Uses vocation default starter weapon attack to keep them fightable.
 */
export function buildAiCombatant(character: CharacterRow): CombatantInput {
  const v = VOCATIONS[character.vocation];
  const armor = 6 + character.level;
  const shield = v.combatStyle === 'melee_tank' || v.combatStyle === 'ranged_balanced' ? 8 : 4;
  const baseAtk = v.combatStyle === 'glass_cannon' || v.combatStyle === 'support_caster' ? 10 : 14 + character.level;
  const isCaster = v.combatStyle === 'glass_cannon' || v.combatStyle === 'support_caster';
  return {
    id: character.id,
    name: character.name,
    vocation: character.vocation,
    level: character.level,
    hp: maxHp(character.vocation, character.level),
    mana: maxMana(character.vocation, character.level),
    skills: character.skills,
    equipment: {
      weaponAtk: baseAtk,
      weaponType: v.preferredWeaponType as CombatantInput['equipment']['weaponType'],
      shieldDef: shield,
      armor,
      wandMin: isCaster ? 8 : undefined,
      wandMax: isCaster ? 18 + Math.floor(character.level / 2) : undefined,
    },
    healthPotions: 1,
    manaPotions: isCaster ? 2 : 0,
    runes: aiRuneLoadout(character.vocation, character.level),
  };
}

/**
 * Give AI opponents a small rune kit so they feel like real Tibia players.
 * Scales with level, vocation-appropriate.
 */
function aiRuneLoadout(vocation: CharacterRow['vocation'], level: number) {
  const lvl = level;
  switch (vocation) {
    case 'sorcerer':
      if (lvl >= 45) return { sd_rune: 2, hmm_rune: 4, gfb_rune: 2, uh_rune: 2 };
      if (lvl >= 25) return { hmm_rune: 4, gfb_rune: 2, uh_rune: 1, ih_rune: 1 };
      if (lvl >= 15) return { hmm_rune: 3, ih_rune: 2 };
      return { ih_rune: 1 };
    case 'druid':
      if (lvl >= 25) return { hmm_rune: 3, uh_rune: 3 };
      if (lvl >= 15) return { hmm_rune: 2, ih_rune: 2 };
      return { ih_rune: 1 };
    case 'paladin':
      if (lvl >= 20) return { hmm_rune: 2, uh_rune: 2 };
      if (lvl >= 10) return { ih_rune: 2 };
      return {};
    case 'knight':
      if (lvl >= 20) return { uh_rune: 3 };
      if (lvl >= 10) return { ih_rune: 2 };
      return {};
    default:
      return {};
  }
}

export const SOUL_POINTS_MAX = 100;
const SOUL_POINT_REGEN_SECONDS = 240;

/** Tibia-style soul point regen (not used for rune crafting anymore; keeps DB coherent). */
export async function regenSoulPoints(
  service: SupabaseClient,
  character: CharacterRow,
  now: Date = new Date(),
): Promise<{ soul_points: number; last_soul_regen_at: string; gained: number }> {
  const lastTs = new Date(character.last_soul_regen_at ?? now.toISOString()).getTime();
  const elapsed = Math.max(0, Math.floor((now.getTime() - lastTs) / 1000));
  const ticks = Math.floor(elapsed / SOUL_POINT_REGEN_SECONDS);
  if (ticks <= 0 || character.soul_points >= SOUL_POINTS_MAX) {
    return {
      soul_points: character.soul_points,
      last_soul_regen_at: character.last_soul_regen_at ?? now.toISOString(),
      gained: 0,
    };
  }
  const newSoul = Math.min(SOUL_POINTS_MAX, character.soul_points + ticks);
  const gained = newSoul - character.soul_points;
  const newTs = new Date(lastTs + ticks * SOUL_POINT_REGEN_SECONDS * 1000);
  await service
    .from('characters')
    .update({
      soul_points: newSoul,
      last_soul_regen_at: newTs.toISOString(),
    })
    .eq('id', character.id);
  return { soul_points: newSoul, last_soul_regen_at: newTs.toISOString(), gained };
}
