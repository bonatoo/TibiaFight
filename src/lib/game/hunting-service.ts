import 'server-only';

import type { SupabaseClient } from '@supabase/supabase-js';
import {
  aggregateEquipment,
  type CharacterRow,
  type InventoryRow,
  type ItemRow,
} from './character-service';
import { applySkillTries, makeRng } from '@/lib/tibia/combat';
import {
  getDisplayName,
  isRarityEligibleItem,
  rollItemRarity,
  type ItemRarityData,
} from './item-rarity';
import { levelFromExp, maxHp, maxMana, type Vocation } from '@/lib/tibia/vocations';
import {
  simulateHunt,
  type HuntCharacterSnapshot,
  type HuntPlaceSnapshot,
  type HuntSessionResult,
  type LootDrop,
  type MonsterSnapshot,
} from '@/lib/tibia/hunting-simulator';
import {
  applyHuntDeathSkillPenalty,
  type HuntDeathSkillChange,
} from '@/lib/tibia/hunt-death-penalty';
import {
  applyQuestProgress,
  computeHuntQuestProgress,
  getTodayQuestsForCharacter,
  utcDateString,
} from './daily-quests';
import {
  destroyEquippedAmuletOfLossAfterDeath,
  hasAmuletOfLossEquipped,
  wipeBackpackOnTempleDeathIfNeeded,
} from './death-inventory';
import { applyAutoLootFilter, parseAutoLootFilter } from './premium-auto-loot';
import {
  buildPremiumLootFlags,
  huntCooldownDecayMultiplier,
  isPremiumActiveAt,
  loadPremiumContext,
} from './premium-service';
import { computePveLootMultiplier, computePveXpMultiplier } from './premium-multipliers';

export interface HuntingPlaceRow {
  id: string;
  name: string;
  description: string;
  recommended_min_level: number;
  recommended_max_level: number;
  recommended_vocations: string | null;
  base_exp_per_hour: number;
  danger_level: number;
  background_class: string | null;
  sort_order: number;
  loot_gold_min: number | null;
  loot_gold_max: number | null;
  /** Premium Account required to hunt here (Edron / Darashia hubs). */
  requires_premium?: boolean | null;
}

interface MonsterRow {
  id: string;
  name: string;
  hp: number;
  exp: number;
  attack: number;
  defense: number;
  armor: number;
  element: string;
  speed: number;
}

interface PlaceMonsterRow {
  place_id: string;
  monster_id: string;
  weight: number;
}

interface LootRow {
  monster_id: string;
  item_id: string;
  chance: number;
  min_amount: number;
  max_amount: number;
}

interface PlaceRareLootRow extends LootRow {
  place_id: string;
}

function parseRecommendedVocations(raw: string | null): Vocation[] | null {
  if (!raw?.trim()) return null;
  const vocations = raw
    .split(',')
    .map((v) => v.trim())
    .filter((v): v is Vocation => v === 'knight' || v === 'paladin' || v === 'sorcerer' || v === 'druid');
  return vocations.length ? vocations : null;
}

export async function listHuntingPlaces(
  client: SupabaseClient,
): Promise<HuntingPlaceRow[]> {
  const { data } = await client
    .from('hunting_places')
    .select('*')
    .order('sort_order');
  return ((data as HuntingPlaceRow[]) ?? []);
}

/** Load one place plus all its monsters + loot tables in three round-trips. */
export async function loadPlaceSnapshot(
  client: SupabaseClient,
  placeId: string,
): Promise<HuntPlaceSnapshot | null> {
  const { data: placeData } = await client
    .from('hunting_places')
    .select('*')
    .eq('id', placeId)
    .maybeSingle();
  const place = placeData as HuntingPlaceRow | null;
  if (!place) return null;

  const { data: linkRows } = await client
    .from('hunting_place_monsters')
    .select('*')
    .eq('place_id', placeId);
  const links = (linkRows as PlaceMonsterRow[]) ?? [];
  if (links.length === 0) return null;

  const monsterIds = links.map((l) => l.monster_id);
  const { data: monsterRows } = await client
    .from('monsters')
    .select('*')
    .in('id', monsterIds);
  const monsters = (monsterRows as MonsterRow[]) ?? [];

  const { data: lootRows } = await client
    .from('monster_loot')
    .select('*')
    .in('monster_id', monsterIds);
  const lootByMonster: Record<string, LootDrop[]> = {};
  for (const row of (lootRows as LootRow[]) ?? []) {
    (lootByMonster[row.monster_id] ??= []).push({
      itemId: row.item_id,
      chance: Number(row.chance),
      min: row.min_amount,
      max: row.max_amount,
    });
  }

  const { data: rareLootRows } = await client
    .from('hunting_place_rare_loot')
    .select('*')
    .eq('place_id', placeId)
    .in('monster_id', monsterIds);
  for (const row of (rareLootRows as PlaceRareLootRow[]) ?? []) {
    const drops = (lootByMonster[row.monster_id] ??= []);
    const drop: LootDrop = {
      itemId: row.item_id,
      chance: Number(row.chance),
      min: row.min_amount,
      max: row.max_amount,
    };
    const existingIndex = drops.findIndex((d) => d.itemId === row.item_id);
    if (existingIndex >= 0) drops[existingIndex] = drop;
    else drops.push(drop);
  }

  const monsterSnapshots: MonsterSnapshot[] = links.map((l) => {
    const m = monsters.find((x) => x.id === l.monster_id);
    if (!m) throw new Error(`Monster ${l.monster_id} missing`);
    return { ...m, weight: l.weight };
  });

  return {
    id: place.id,
    name: place.name,
    recommendedMinLevel: place.recommended_min_level,
    recommendedMaxLevel: place.recommended_max_level,
    recommendedVocations: parseRecommendedVocations(place.recommended_vocations),
    baseExpPerHour: place.base_exp_per_hour,
    dangerLevel: place.danger_level,
    lootGoldMin: place.loot_gold_min,
    lootGoldMax: place.loot_gold_max,
    monsters: monsterSnapshots,
    loot: lootByMonster,
  };
}

export function buildHuntCharacterSnapshot(
  character: CharacterRow,
  inventory: InventoryRow[],
): HuntCharacterSnapshot {
  const eq = aggregateEquipment(inventory);
  const healthPotions = inventory
    .filter((i) => i.item.id === 'health_potion' && !i.equipped_slot)
    .reduce((s, i) => s + i.quantity, 0);
  const strongHealthPotions = inventory
    .filter((i) => i.item.id === 'strong_health_potion' && !i.equipped_slot)
    .reduce((s, i) => s + i.quantity, 0);
  const manaPotions = inventory
    .filter((i) => i.item.id === 'mana_potion' && !i.equipped_slot)
    .reduce((s, i) => s + i.quantity, 0);

  const countRune = (id: string) =>
    inventory
      .filter((i) => i.item.id === id && !i.equipped_slot)
      .reduce((s, i) => s + i.quantity, 0);

  return {
    id: character.id,
    name: character.name,
    vocation: character.vocation,
    level: character.level,
    experience: character.experience,
    skills: character.skills,
    equipment: eq,
    healthPotions,
    strongHealthPotions,
    manaPotions,
    runes: {
      ih:  countRune('ih_rune'),
      uh:  countRune('uh_rune'),
      hmm: countRune('hmm_rune'),
      sd:  countRune('sd_rune'),
      gfb: countRune('gfb_rune'),
    },
  };
}

/**
 * Decrement a stackable consumable (potions) by `amount` across any number of
 * rows matching the item. Deletes rows when they hit zero.
 */
async function decrementPotions(
  service: SupabaseClient,
  characterId: string,
  inventory: InventoryRow[],
  itemId: string,
  amount: number,
): Promise<void> {
  if (amount <= 0) return;
  const rows = inventory
    .filter((i) => i.item.id === itemId && !i.equipped_slot)
    .sort((a, b) => a.quantity - b.quantity);
  let left = amount;
  for (const row of rows) {
    if (left <= 0) break;
    const take = Math.min(row.quantity, left);
    const newQty = row.quantity - take;
    left -= take;
    if (newQty <= 0) {
      await service.from('inventory').delete().eq('id', row.id);
    } else {
      await service.from('inventory').update({ quantity: newQty }).eq('id', row.id);
    }
  }
}

export interface ResolvedHunt {
  place: HuntingPlaceRow;
  result: HuntSessionResult;
  /** Item rows we tried to add — mapped for the result UI. */
  lootDetails: { item: ItemRow; quantity: number; rarity: ItemRarityData | null }[];
  rewards: {
    xp_gained: number;
    xp_lost: number;
    gold_gained: number;
    new_level: number;
    new_experience: number;
    leveled_up: boolean;
    leveled_down: boolean;
    died: boolean;
    skills_after: Record<string, number>;
    skill_tries_after: Record<string, number>;
    death_skill_changes: HuntDeathSkillChange[];
    quest_progress: { questId: string; delta: number }[];
    /** Hunt died: temple stripped unequipped inventory (false if equipped Amulet of Loss protected). */
    death_backpack_lost: boolean;
    /** Hunt died with Amulet of Loss equipped in neck slot — backpack rows kept; only that worn copy consumed. */
    death_amulet_of_loss_protect: boolean;
  };
  session_id: string | null;
}

/**
 * Single `characters` row UPDATE — atomic in Postgres (no partial column writes).
 * `row` must already include death-penalty math when `result.died`.
 */
export async function applyDeathPenalty(
  service: SupabaseClient,
  characterId: string,
  row: {
    experience: number;
    level: number;
    gold: number;
    skills: Record<string, number>;
    skill_tries: Record<string, number>;
    hp_current: number;
    mana_current: number;
  },
): Promise<void> {
  const { error } = await service
    .from('characters')
    .update({
      experience: row.experience,
      level: row.level,
      gold: row.gold,
      skills: row.skills,
      skill_tries: row.skill_tries,
      hp_current: row.hp_current,
      mana_current: row.mana_current,
      updated_at: new Date().toISOString(),
    })
    .eq('id', characterId);
  if (error) throw new Error(error.message);
}

/**
 * Runs one hunt and persists every side-effect (XP, gold, skills, inventory,
 * daily-quest progress, hunting_sessions log row).
 */
export async function runAndPersistHunt(
  service: SupabaseClient,
  character: CharacterRow,
  inventory: InventoryRow[],
  place: HuntingPlaceRow,
  durationMinutes: number,
  seed: number = Date.now(),
  options: { lootbagEnabled?: boolean } = {},
): Promise<ResolvedHunt> {
  const snapshot = await loadPlaceSnapshot(service, place.id);
  if (!snapshot) throw new Error('Place has no monsters configured');

  const now = new Date();
  const { entitlements, boosts } = await loadPremiumContext(service, character.user_id, now);
  const premiumExpiresAt = entitlements?.premium_expires_at ?? null;
  const premiumActive = isPremiumActiveAt(premiumExpiresAt, now);
  const flags = buildPremiumLootFlags(premiumExpiresAt, boosts, now);

  if (place.requires_premium === true && !premiumActive) {
    throw new Error('Premium Account required for this hunting ground.');
  }

  const charSnapshot = buildHuntCharacterSnapshot(character, inventory);
  const result = simulateHunt({
    character: charSnapshot,
    place: snapshot,
    durationMinutes,
    seed,
    lootbag: { enabled: options.lootbagEnabled === true },
    pveXpMultiplier: computePveXpMultiplier(flags),
    pveLootMultiplier: computePveLootMultiplier(flags),
    cooldownDecayMultiplier: huntCooldownDecayMultiplier(flags.premiumActive),
  });

  if (premiumActive && !result.died) {
    const cfg = parseAutoLootFilter(entitlements?.auto_loot_filter);
    const filtered = applyAutoLootFilter(result.loot, cfg);
    result.loot = filtered;
  }

  let deathSkillChanges: HuntDeathSkillChange[] = [];
  const newSkillsState = result.died
    ? (() => {
        const pen = applyHuntDeathSkillPenalty(
          character.vocation as Vocation,
          character.skills as Record<string, number>,
          character.skill_tries as Record<string, number>,
        );
        deathSkillChanges = pen.changes;
        return { skills: pen.skills, tries: pen.skill_tries };
      })()
    : applySkillTries(
        character.vocation,
        character.skills as Record<string, number>,
        character.skill_tries as Record<string, number>,
        result.skillTries,
      );

  if (result.died && result.experienceAfterDeath === undefined) {
    throw new Error('Hunt simulator returned died=true without experienceAfterDeath');
  }
  const newExp = result.died
    ? (result.experienceAfterDeath as number)
    : Math.max(0, character.experience + result.expGained - result.expLost);
  const newLevel = levelFromExp(newExp);
  const leveledUp = newLevel > character.level;
  const leveledDown = newLevel < character.level;
  const newGold = result.died ? character.gold : character.gold + result.goldGained;

  let nextHp: number;
  let nextMp: number;
  if (result.died) {
    nextHp = maxHp(character.vocation as Vocation, newLevel);
    nextMp = maxMana(character.vocation as Vocation, newLevel);
  } else {
    nextHp = leveledUp ? maxHp(character.vocation as Vocation, newLevel) : result.finalHp;
    nextMp = leveledUp ? maxMana(character.vocation as Vocation, newLevel) : result.finalMp;
  }

  await applyDeathPenalty(service, character.id, {
    experience: newExp,
    level: newLevel,
    gold: newGold,
    skills: newSkillsState.skills,
    skill_tries: newSkillsState.tries,
    hp_current: nextHp,
    mana_current: nextMp,
  });

  // Deduct consumed potions from inventory (stackable rows).
  await decrementPotions(service, character.id, inventory, 'health_potion', result.potionsConsumed.health);
  await decrementPotions(
    service,
    character.id,
    inventory,
    'strong_health_potion',
    result.potionsConsumed.strongHealth,
  );
  await decrementPotions(service, character.id, inventory, 'mana_potion', result.potionsConsumed.mana);
  await decrementPotions(service, character.id, inventory, 'ih_rune',  result.runesConsumed.ih);
  await decrementPotions(service, character.id, inventory, 'uh_rune',  result.runesConsumed.uh);
  await decrementPotions(service, character.id, inventory, 'hmm_rune', result.runesConsumed.hmm);
  await decrementPotions(service, character.id, inventory, 'sd_rune',  result.runesConsumed.sd);
  await decrementPotions(service, character.id, inventory, 'gfb_rune', result.runesConsumed.gfb);

  let deathBackpackLost = false;
  let deathAmuletOfLossProtect = false;
  if (result.died) {
    deathAmuletOfLossProtect = hasAmuletOfLossEquipped(inventory);
    deathBackpackLost = await wipeBackpackOnTempleDeathIfNeeded(
      service,
      character.id,
      deathAmuletOfLossProtect,
    );
    if (deathAmuletOfLossProtect) {
      await destroyEquippedAmuletOfLossAfterDeath(service, character.id);
    }
    result.log.push({
      t: Math.min(result.totalSeconds, durationMinutes * 60),
      kind: 'system',
      message: deathAmuletOfLossProtect
        ? 'Your equipped Amulet of Loss protected your backpack!'
        : 'Temple rule: everything you carried in your backpack is lost!',
    });
    if (deathAmuletOfLossProtect) {
      result.log.push({
        t: Math.min(result.totalSeconds, durationMinutes * 60),
        kind: 'system',
        message: 'Your equipped Amulet of Loss was destroyed.',
      });
    }
  }

  // Persist loot to inventory (stack onto existing rows when possible).
  const lootDetails: { item: ItemRow; quantity: number; rarity: ItemRarityData | null }[] = [];
  const lootEntries = Object.entries(result.loot);
  if (lootEntries.length > 0) {
    const rarityRng = makeRng(seed ^ 0x9e3779b9);
    const itemIds = lootEntries.map(([id]) => id);
    const { data: itemRows } = await service
      .from('items')
      .select('*')
      .in('id', itemIds);
    const items = (itemRows as ItemRow[]) ?? [];
    const itemById = new Map(items.map((i) => [i.id, i]));

    const { data: existingInv } = await service
      .from('inventory')
      .select('id, item_id, quantity, equipped_slot')
      .eq('character_id', character.id)
      .in('item_id', itemIds)
      .is('equipped_slot', null);
    const invByItem = new Map(
      (
        (existingInv ?? []) as { id: string; item_id: string; quantity: number }[]
      ).map((r) => [r.item_id, r]),
    );

    for (const [itemId, qty] of lootEntries) {
      const item = itemById.get(itemId);
      if (!item) continue;

      if (isRarityEligibleItem(item)) {
        for (let i = 0; i < qty; i++) {
          const rarity = rollItemRarity(item, rarityRng, { lootContext: 'hunt' });
          lootDetails.push({ item, quantity: 1, rarity });
          await service
            .from('inventory')
            .insert({ character_id: character.id, item_id: itemId, quantity: 1, rarity });
        }
        continue;
      }

      lootDetails.push({ item, quantity: qty, rarity: null });
      const existing = invByItem.get(itemId);
      if (existing) {
        await service
          .from('inventory')
          .update({ quantity: existing.quantity + qty })
          .eq('id', existing.id);
      } else {
        await service
          .from('inventory')
          .insert({ character_id: character.id, item_id: itemId, quantity: qty });
      }
    }
  }

  // Persist session row + log (truncate log to keep row reasonable).
  const trimmedLog = result.log.slice(-300);
  const { data: sessionRow } = await service
    .from('hunting_sessions')
    .insert({
      character_id: character.id,
      place_id: place.id,
      duration_minutes: durationMinutes,
      exp_gained: result.expGained,
      gold_gained: result.goldGained,
      monsters_killed: result.monstersKilled,
      damage_dealt: result.damageDealt,
      damage_taken: result.damageTaken,
      died: result.died,
      loot_summary: lootDetails.map((l) => ({
        item_id: l.item.id,
        name: getDisplayName(l.item, l.rarity),
        quantity: l.quantity,
        rarity: l.rarity,
      })),
      log: trimmedLog,
      lootbag_enabled: result.lootbag?.enabled ?? false,
      lootbag_success: result.lootbag?.enabled ? result.lootbag.success : null,
      lootbag_bonus_gold: result.lootbag?.bonusGold ?? 0,
      lootbag_message: result.lootbag?.message ?? null,
    })
    .select('id')
    .maybeSingle();

  let questProgress: { questId: string; delta: number }[] = [];
  if (!result.died) {
    try {
      const today = utcDateString();
      const todayQuests = await getTodayQuestsForCharacter(
        service,
        character.id,
        character.vocation as Vocation,
        today,
      );
      questProgress = computeHuntQuestProgress(todayQuests, {
        monstersKilled: result.monstersKilled,
        damageDealt: result.damageDealt,
      }).map((u) => ({ questId: u.questId, delta: u.delta }));
      await applyQuestProgress(service, character.id, questProgress, today);
    } catch (err) {
      console.error('hunt quest progress failed', err);
    }
  }

  return {
    place,
    result,
    lootDetails,
    rewards: {
      xp_gained: result.expGained,
      xp_lost: result.expLost,
      gold_gained: result.goldGained,
      new_level: newLevel,
      new_experience: newExp,
      leveled_up: leveledUp,
      leveled_down: leveledDown,
      died: result.died,
      skills_after: newSkillsState.skills,
      skill_tries_after: newSkillsState.tries,
      death_skill_changes: result.died ? deathSkillChanges : [],
      quest_progress: questProgress,
      death_backpack_lost: deathBackpackLost,
      death_amulet_of_loss_protect: deathAmuletOfLossProtect,
    },
    session_id: (sessionRow as { id: string } | null)?.id ?? null,
  };
}
