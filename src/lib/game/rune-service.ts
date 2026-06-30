import 'server-only';

import type { SupabaseClient } from '@supabase/supabase-js';
import {
  GLOBAL_RUNE_COOLDOWN_MS,
  RUNE_MAKING_BY_ID,
  remainingGlobalCraftCooldownMs,
  runeSpellsForDisplay,
  type RuneMakingSpell,
} from '@/lib/tibia/runes';
import { maxMana, type Vocation } from '@/lib/tibia/vocations';
import type { CharacterRow, InventoryRow } from './character-service';
import {
  FOOD_MANA_REGEN_DURATION_SEC,
  FOOD_MANA_REGEN_PER_SEC,
} from './food-mana-service';

export interface RuneCraftInfo {
  spell: RuneMakingSpell;
  can_cast: boolean;
  reason?: string;
  max_casts: number;
}

export interface RuneInventory {
  item_id: string;
  name: string;
  quantity: number;
}

export interface FoodInventoryRow {
  item_id: string;
  name: string;
  quantity: number;
}

export interface RuneInfoPayload {
  vocation: Vocation;
  mana_current: number;
  mana_max: number;
  magic_level: number;
  blank_runes: number;
  total_food: number;
  filled_runes: RuneInventory[];
  spells: RuneCraftInfo[];
  cooldown_remaining_sec: number;
  food_buff: { remaining_sec: number; mp_per_sec: number } | null;
  food_inventory: FoodInventoryRow[];
  knight_no_craft: boolean;
}

function countItem(inventory: InventoryRow[], id: string): number {
  return inventory
    .filter((i) => i.item.id === id && !i.equipped_slot)
    .reduce((s, i) => s + i.quantity, 0);
}

function buildCraftReasons(
  spell: RuneMakingSpell,
  vocation: Vocation,
  opts: {
    level: number;
    ml: number;
    mp: number;
    blanks: number;
    cooldownMs: number;
    knight: boolean;
  },
): string[] {
  if (opts.knight) return ['Knights cannot craft runes.'];
  if (opts.cooldownMs > 0) return ['Rune on cooldown'];
  if (!spell.vocations.includes(vocation)) return ['Your vocation cannot craft this rune.'];
  if (opts.level < spell.minLevel) return [`Requires level ${spell.minLevel}.`];
  if (opts.ml < spell.minMagicLevel) return [`Requires magic level ${spell.minMagicLevel}.`];
  if (opts.mp < spell.manaCost) return ['Not enough mana.'];
  if (opts.blanks < spell.blankRunes) return ['Not enough blank runes.'];
  return [];
}

export function computeRuneInfo(character: CharacterRow, inventory: InventoryRow[]): RuneInfoPayload {
  const mp = character.mana_current;
  const ml = character.skills.magic ?? 0;
  const blanks = countItem(inventory, 'blank_rune');
  const v = character.vocation;
  const knight = v === 'knight';
  const cooldownMs = remainingGlobalCraftCooldownMs(character.last_rune_craft_at);
  const cooldownSec = Math.ceil(cooldownMs / 1000);

  const filled: RuneInventory[] = [];
  const runeIds = ['ih_rune', 'uh_rune', 'hmm_rune', 'sd_rune', 'gfb_rune'];
  for (const id of runeIds) {
    const qty = countItem(inventory, id);
    if (qty > 0) {
      const name =
        inventory.find((i) => i.item.id === id)?.item.name ??
        id.replace('_rune', '').toUpperCase();
      filled.push({ item_id: id, name, quantity: qty });
    }
  }

  const foodMap = new Map<string, FoodInventoryRow>();
  let totalFood = 0;
  for (const row of inventory) {
    if (row.equipped_slot || row.item.type !== 'food') continue;
    totalFood += row.quantity;
    const id = row.item.id;
    const prev = foodMap.get(id);
    if (prev) prev.quantity += row.quantity;
    else foodMap.set(id, { item_id: id, name: row.item.name, quantity: row.quantity });
  }
  const food_inventory = [...foodMap.values()].sort((a, b) => a.name.localeCompare(b.name));

  let food_buff: RuneInfoPayload['food_buff'] = null;
  const until = character.food_mana_regen_until;
  const rate = character.food_mana_regen_per_sec;
  if (until && rate && rate > 0) {
    const untilT = new Date(until).getTime();
    const now = Date.now();
    if (untilT > now) {
      food_buff = {
        remaining_sec: Math.ceil((untilT - now) / 1000),
        mp_per_sec: rate,
      };
    }
  }

  const displaySpells = runeSpellsForDisplay(v);

  const spells: RuneCraftInfo[] = displaySpells.map((s) => {
    const reasons = buildCraftReasons(s, v, {
      level: character.level,
      ml,
      mp,
      blanks,
      cooldownMs,
      knight,
    });
    const canCast = reasons.length === 0;
    const maxByMana = Math.floor(mp / s.manaCost);
    const maxByBlank = Math.floor(blanks / s.blankRunes);
    const maxCasts = canCast ? Math.max(0, Math.min(maxByMana, maxByBlank)) : 0;
    return {
      spell: s,
      can_cast: canCast,
      reason: canCast ? undefined : reasons[0],
      max_casts: maxCasts,
    };
  });

  return {
    vocation: v,
    mana_current: mp,
    mana_max: maxMana(character.vocation, character.level),
    magic_level: ml,
    blank_runes: blanks,
    total_food: totalFood,
    filled_runes: filled,
    spells,
    cooldown_remaining_sec: cooldownSec,
    food_buff,
    food_inventory,
    knight_no_craft: knight,
  };
}

export interface CraftResult {
  spell_id: string;
  casts: number;
  runes_produced: number;
  rune_id: string;
  mana_spent: number;
  blank_runes_spent: number;
  mana_current_after: number;
  cooldown_seconds: number;
  message: string;
}

async function addInventoryStack(
  service: SupabaseClient,
  characterId: string,
  itemId: string,
  qty: number,
): Promise<void> {
  const { data: existing } = await service
    .from('inventory')
    .select('id, quantity')
    .eq('character_id', characterId)
    .eq('item_id', itemId)
    .is('equipped_slot', null)
    .maybeSingle();
  if (existing) {
    const row = existing as { id: string; quantity: number };
    await service.from('inventory').update({ quantity: row.quantity + qty }).eq('id', row.id);
  } else {
    await service
      .from('inventory')
      .insert({ character_id: characterId, item_id: itemId, quantity: qty, equipped_slot: null });
  }
}

async function consumeInventory(
  service: SupabaseClient,
  characterId: string,
  itemId: string,
  qty: number,
): Promise<boolean> {
  const { data: rows } = await service
    .from('inventory')
    .select('id, quantity')
    .eq('character_id', characterId)
    .eq('item_id', itemId)
    .is('equipped_slot', null)
    .order('quantity', { ascending: false });
  let remaining = qty;
  for (const row of (rows ?? []) as { id: string; quantity: number }[]) {
    if (remaining <= 0) break;
    const take = Math.min(row.quantity, remaining);
    remaining -= take;
    const newQty = row.quantity - take;
    if (newQty === 0) {
      await service.from('inventory').delete().eq('id', row.id);
    } else {
      await service.from('inventory').update({ quantity: newQty }).eq('id', row.id);
    }
  }
  return remaining === 0;
}

function craftSuccessMessage(spell: RuneMakingSpell, runesProduced: number): string {
  const name = spell.runeName;
  if (runesProduced === 1) return `Successfully crafted 1 ${name} rune.`;
  return `Successfully crafted ${runesProduced} ${name} runes.`;
}

async function fetchCharacter(service: SupabaseClient, id: string): Promise<CharacterRow | null> {
  const { data } = await service.from('characters').select('*').eq('id', id).maybeSingle();
  return (data as CharacterRow | null) ?? null;
}

export async function eatFoodForManaBuff(
  service: SupabaseClient,
  character: CharacterRow,
  inventory: InventoryRow[],
  foodItemId: string,
  now: Date = new Date(),
): Promise<{ ok: true } | { error: string }> {
  const row = inventory.find((i) => i.item.id === foodItemId && !i.equipped_slot);
  if (!row || row.quantity < 1) return { error: 'You do not have that food.' };
  if (row.item.type !== 'food') return { error: 'That is not food.' };

  const consumed = await consumeInventory(service, character.id, foodItemId, 1);
  if (!consumed) return { error: 'Failed to consume food.' };

  const until = new Date(now.getTime() + FOOD_MANA_REGEN_DURATION_SEC * 1000).toISOString();
  await service
    .from('characters')
    .update({
      food_mana_regen_until: until,
      food_mana_regen_per_sec: FOOD_MANA_REGEN_PER_SEC,
      last_food_mana_tick_at: now.toISOString(),
      updated_at: now.toISOString(),
    })
    .eq('id', character.id);

  return { ok: true };
}

export async function craftRune(
  service: SupabaseClient,
  character: CharacterRow,
  inventory: InventoryRow[],
  spellId: string,
  castsRequested: number,
): Promise<CraftResult | { error: string; seconds_remaining?: number }> {
  if (character.vocation === 'knight') {
    return { error: 'Knights cannot craft runes.' };
  }

  const spell = RUNE_MAKING_BY_ID.get(spellId);
  if (!spell) return { error: 'Unknown spell.' };
  if (!spell.vocations.includes(character.vocation)) {
    return { error: 'Your vocation cannot craft this rune.' };
  }
  if (character.level < spell.minLevel) return { error: `Requires level ${spell.minLevel}.` };
  if ((character.skills.magic ?? 0) < spell.minMagicLevel) {
    return { error: `Requires magic level ${spell.minMagicLevel}.` };
  }

  const fresh = await fetchCharacter(service, character.id);
  if (!fresh) return { error: 'Character not found.' };

  const cdMs = remainingGlobalCraftCooldownMs(fresh.last_rune_craft_at);
  if (cdMs > 0) {
    return {
      error: 'Rune on cooldown.',
      seconds_remaining: Math.ceil(cdMs / 1000),
    };
  }

  const blanks = countItem(inventory, 'blank_rune');
  const manaCost = spell.manaCost;

  const maxByMana = Math.floor(fresh.mana_current / manaCost);
  const maxByBlank = Math.floor(blanks / spell.blankRunes);
  const casts = Math.max(0, Math.min(castsRequested, maxByMana, maxByBlank));
  if (casts <= 0) {
    if (fresh.mana_current < manaCost) return { error: 'Not enough mana.' };
    if (blanks < spell.blankRunes) return { error: 'Not enough blank runes.' };
    return { error: 'Cannot craft right now.' };
  }

  const manaSpent = manaCost * casts;
  const blankSpent = spell.blankRunes * casts;
  const runesProduced = spell.runesProduced * casts;

  const consumed = await consumeInventory(service, fresh.id, 'blank_rune', blankSpent);
  if (!consumed) return { error: 'Failed to consume blank runes.' };

  const newMana = Math.max(0, fresh.mana_current - manaSpent);
  const craftTime = new Date().toISOString();

  await service
    .from('characters')
    .update({
      mana_current: newMana,
      last_rune_craft_at: craftTime,
      updated_at: craftTime,
    })
    .eq('id', fresh.id);

  await addInventoryStack(service, fresh.id, spell.runeId, runesProduced);

  const cdSec = Math.ceil(GLOBAL_RUNE_COOLDOWN_MS / 1000);

  return {
    spell_id: spell.id,
    casts,
    runes_produced: runesProduced,
    rune_id: spell.runeId,
    mana_spent: manaSpent,
    blank_runes_spent: blankSpent,
    mana_current_after: newMana,
    cooldown_seconds: cdSec,
    message: craftSuccessMessage(spell, runesProduced),
  };
}
