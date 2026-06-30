import 'server-only';

import type { SupabaseClient } from '@supabase/supabase-js';
import {
  aggregateEquipment,
  type CharacterRow,
  type InventoryRow,
} from './character-service';
import { isRarityEligibleItem, rollItemRarity } from './item-rarity';
import { ensureActiveBoss, type WorldBossRow } from './boss-scheduler';
import {
  simulateBossAttempt,
  type BossAttemptResult,
  type BossCharacterSnapshot,
  type BossSnapshot,
} from '@/lib/tibia/boss-simulator';
import { expForLevel, maxHp, maxMana, type Vocation } from '@/lib/tibia/vocations';
import {
  computePveLootMultiplier,
  computePveXpMultiplier,
  scaleGoldDrop,
  scaleLootQuantity,
} from './premium-multipliers';
import { buildPremiumLootFlags, loadPremiumContext } from './premium-service';

export const DAILY_ATTEMPTS = 3;
/** Per-attempt damage ceiling so a single hero can't solo a raid: 7.5% of max HP. */
const DAMAGE_CAP_RATIO = 0.075;

export interface BossAttemptRecord {
  id: string;
  boss_id: string;
  character_id: string;
  damage_dealt: number;
  rounds: number;
  created_at: string;
  character_name?: string;
  character_vocation?: Vocation;
}

export interface BossLeaderboardEntry {
  character_id: string;
  character_name: string;
  vocation: Vocation;
  total_damage: number;
  attempts: number;
  share: number;
}

export interface BossInfoView {
  boss: WorldBossRow | null;
  my_attempts_today: number;
  attempts_remaining: number;
  leaderboard: BossLeaderboardEntry[];
  total_participants: number;
  pending_rewards: PendingReward[];
}

export interface PendingReward {
  id: string;
  boss_id: string;
  boss_name: string;
  rank: number;
  damage_share: number;
  reward_xp: number;
  reward_gold: number;
  item_id: string | null;
  item_name: string | null;
  item_quantity: number;
  created_at: string;
}

function buildSnapshot(character: CharacterRow, inventory: InventoryRow[]): BossCharacterSnapshot {
  const eq = aggregateEquipment(inventory);
  return {
    id: character.id,
    name: character.name,
    vocation: character.vocation,
    level: character.level,
    hpCurrent: character.hp_current,
    mpCurrent: character.mana_current,
    hpMax: maxHp(character.vocation, character.level),
    mpMax: maxMana(character.vocation, character.level),
    skills: character.skills,
    equipment: eq,
  };
}

function utcDayStart(now: Date = new Date()): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}

async function countMyAttemptsToday(
  service: SupabaseClient,
  bossId: string,
  characterId: string,
): Promise<number> {
  const day = utcDayStart().toISOString();
  const { count } = await service
    .from('boss_attempts')
    .select('*', { count: 'exact', head: true })
    .eq('boss_id', bossId)
    .eq('character_id', characterId)
    .gte('created_at', day);
  return count ?? 0;
}

async function loadLeaderboard(
  service: SupabaseClient,
  bossId: string,
  totalDamage: number,
): Promise<BossLeaderboardEntry[]> {
  // Aggregate by character. Pull all attempts then fold; numbers are small
  // (per-boss = worst case few hundred attempts).
  const { data: attempts } = await service
    .from('boss_attempts')
    .select('character_id, damage_dealt, characters(name, vocation)')
    .eq('boss_id', bossId);
  const rows =
    (attempts as unknown as {
      character_id: string;
      damage_dealt: number;
      characters: { name: string; vocation: Vocation } | null;
    }[]) ?? [];
  const byId = new Map<string, BossLeaderboardEntry>();
  for (const r of rows) {
    const existing = byId.get(r.character_id);
    if (existing) {
      existing.total_damage += r.damage_dealt;
      existing.attempts += 1;
    } else {
      byId.set(r.character_id, {
        character_id: r.character_id,
        character_name: r.characters?.name ?? 'Unknown',
        vocation: r.characters?.vocation ?? 'knight',
        total_damage: r.damage_dealt,
        attempts: 1,
        share: 0,
      });
    }
  }
  const list = Array.from(byId.values()).sort((a, b) => b.total_damage - a.total_damage);
  for (const row of list) {
    row.share = totalDamage > 0 ? row.total_damage / totalDamage : 0;
  }
  return list;
}

async function loadPendingRewards(
  service: SupabaseClient,
  characterId: string,
): Promise<PendingReward[]> {
  const { data } = await service
    .from('boss_rewards')
    .select(
      'id, boss_id, rank, damage_share, reward_xp, reward_gold, item_id, item_quantity, claimed, created_at, bosses:world_bosses(name), item:items(name)',
    )
    .eq('character_id', characterId)
    .eq('claimed', false)
    .order('created_at', { ascending: false })
    .limit(25);
  const rows =
    (data as unknown as {
      id: string;
      boss_id: string;
      rank: number;
      damage_share: number;
      reward_xp: number;
      reward_gold: number;
      item_id: string | null;
      item_quantity: number;
      created_at: string;
      bosses: { name: string } | null;
      item: { name: string } | null;
    }[]) ?? [];
  return rows.map((r) => ({
    id: r.id,
    boss_id: r.boss_id,
    boss_name: r.bosses?.name ?? 'Boss',
    rank: r.rank,
    damage_share: Number(r.damage_share),
    reward_xp: r.reward_xp,
    reward_gold: r.reward_gold,
    item_id: r.item_id,
    item_name: r.item?.name ?? null,
    item_quantity: r.item_quantity,
    created_at: r.created_at,
  }));
}

export async function getBossInfo(
  service: SupabaseClient,
  character: CharacterRow,
): Promise<BossInfoView> {
  const boss = await ensureActiveBoss(service);
  if (!boss) {
    const pending = await loadPendingRewards(service, character.id);
    return {
      boss: null,
      my_attempts_today: 0,
      attempts_remaining: DAILY_ATTEMPTS,
      leaderboard: [],
      total_participants: 0,
      pending_rewards: pending,
    };
  }
  const [myAttempts, leaderboard, pending] = await Promise.all([
    countMyAttemptsToday(service, boss.id, character.id),
    loadLeaderboard(service, boss.id, boss.total_damage),
    loadPendingRewards(service, character.id),
  ]);
  return {
    boss,
    my_attempts_today: myAttempts,
    attempts_remaining: Math.max(0, DAILY_ATTEMPTS - myAttempts),
    leaderboard,
    total_participants: boss.total_participants,
    pending_rewards: pending,
  };
}

export interface ResolvedAttempt {
  attempt: BossAttemptResult;
  boss_hp_before: number;
  boss_hp_after: number;
  boss_defeated: boolean;
  attempts_remaining: number;
  rewards_distributed: number;
}

export async function runBossAttempt(
  service: SupabaseClient,
  character: CharacterRow,
  inventory: InventoryRow[],
  seed: number = Date.now(),
): Promise<ResolvedAttempt | { error: string }> {
  const boss = await ensureActiveBoss(service);
  if (!boss) return { error: 'No active boss' };
  if (boss.status !== 'active') return { error: 'Boss already defeated' };
  if (character.level < boss.min_level) {
    return { error: `You must be at least level ${boss.min_level}.` };
  }
  const myToday = await countMyAttemptsToday(service, boss.id, character.id);
  if (myToday >= DAILY_ATTEMPTS) {
    return { error: 'Daily attempt limit reached.' };
  }

  const snap = buildSnapshot(character, inventory);
  const bossSnap: BossSnapshot = {
    id: boss.id,
    name: boss.name,
    attack: boss.attack,
    defense: boss.defense,
    armor: boss.armor,
    element: boss.element,
    tier: 1,
  };
  const damageCap = Math.floor(boss.max_hp * DAMAGE_CAP_RATIO);
  const result = simulateBossAttempt({
    character: snap,
    boss: bossSnap,
    seed,
    damageCap,
  });

  // Clamp damage to what's left of the boss.
  const actualDamage = Math.min(result.damageDealt, boss.current_hp);
  const bossHpAfter = Math.max(0, boss.current_hp - actualDamage);
  const isFirstContribution = myToday === 0;

  // Persist attempt row.
  await service.from('boss_attempts').insert({
    boss_id: boss.id,
    character_id: character.id,
    damage_dealt: actualDamage,
    rounds: result.rounds,
    character_hp_after: result.hpAfter,
    character_mp_after: result.mpAfter,
    log: result.log,
  });

  // Update boss HP + aggregate counters.
  const defeated = bossHpAfter === 0;
  const updates: Record<string, unknown> = {
    current_hp: bossHpAfter,
    total_damage: Number(boss.total_damage) + actualDamage,
    total_participants: isFirstContribution
      ? boss.total_participants + 1
      : boss.total_participants,
  };
  if (defeated) {
    updates.status = 'defeated';
    updates.defeated_at = new Date().toISOString();
  }
  await service.from('world_bosses').update(updates).eq('id', boss.id);

  // Update character HP/MP to reflect the beating.
  await service
    .from('characters')
    .update({
      hp_current: Math.min(
        maxHp(character.vocation, character.level),
        Math.max(1, result.hpAfter),
      ),
      mana_current: Math.max(0, result.mpAfter),
      updated_at: new Date().toISOString(),
    })
    .eq('id', character.id);

  let rewardsDistributed = 0;
  if (defeated) {
    rewardsDistributed = await distributeRewards(service, { ...boss, ...updates } as WorldBossRow);
  }

  const remaining = Math.max(0, DAILY_ATTEMPTS - (myToday + 1));
  return {
    attempt: { ...result, damageDealt: actualDamage },
    boss_hp_before: boss.current_hp,
    boss_hp_after: bossHpAfter,
    boss_defeated: defeated,
    attempts_remaining: remaining,
    rewards_distributed: rewardsDistributed,
  };
}

interface RewardBracket {
  xp: number;
  gold: number;
  itemId?: string;
  itemQty?: number;
}

function rewardBrackets(boss: WorldBossRow): {
  top1: RewardBracket;
  top2to5: RewardBracket;
  top6to10: RewardBracket;
  consolation: RewardBracket;
  trophyId?: string;
} {
  // Tier proxy: max_hp is roughly 80k / 200k / 400k / 650k / 1M.
  const t = boss.max_hp;
  const trophyByName: Record<string, string> = {
    'The Horned Fox': 'horned_fox_pelt',
    Orshabaal: 'orshabaal_tooth',
    Ferumbras: 'ferumbras_amulet',
    Ghazbaran: 'ghazbaran_shard',
    Morgaroth: 'morgaroth_horn',
  };
  const trophy = trophyByName[boss.name];
  // Simple scale — top prize roughly 1 level's worth of XP for a hero of
  // recommended level (min_level + 10).
  const scaleXp = Math.floor(expForLevel(boss.min_level + 10) * 0.25);
  const scaleGold = Math.floor(t * 0.02); // 2% of boss HP in gold for top 1
  return {
    top1: { xp: scaleXp, gold: scaleGold, itemId: trophy, itemQty: 1 },
    top2to5: { xp: Math.floor(scaleXp * 0.45), gold: Math.floor(scaleGold * 0.45), itemId: trophy, itemQty: 1 },
    top6to10: { xp: Math.floor(scaleXp * 0.2), gold: Math.floor(scaleGold * 0.2) },
    consolation: {
      xp: Math.floor(scaleXp * 0.05),
      gold: Math.floor(scaleGold * 0.05),
    },
    trophyId: trophy,
  };
}

export async function distributeRewards(
  service: SupabaseClient,
  boss: WorldBossRow,
): Promise<number> {
  const leaderboard = await loadLeaderboard(service, boss.id, boss.total_damage);
  if (leaderboard.length === 0) return 0;
  const brackets = rewardBrackets(boss);
  const rows: {
    boss_id: string;
    character_id: string;
    rank: number;
    damage_share: number;
    reward_xp: number;
    reward_gold: number;
    item_id: string | null;
    item_quantity: number;
  }[] = [];

  leaderboard.forEach((entry, idx) => {
    if (entry.share < 0.01 && idx >= 10) return; // cutoff for consolation
    const rank = idx + 1;
    let bracket: RewardBracket;
    if (rank === 1) bracket = brackets.top1;
    else if (rank <= 5) bracket = brackets.top2to5;
    else if (rank <= 10) bracket = brackets.top6to10;
    else bracket = brackets.consolation;
    rows.push({
      boss_id: boss.id,
      character_id: entry.character_id,
      rank,
      damage_share: Number(entry.share.toFixed(4)),
      reward_xp: bracket.xp,
      reward_gold: bracket.gold,
      item_id: bracket.itemId ?? null,
      item_quantity: bracket.itemQty ?? 1,
    });
  });
  if (rows.length === 0) return 0;
  // Avoid duplicate insertion if this function runs twice.
  const { data: existing } = await service
    .from('boss_rewards')
    .select('id')
    .eq('boss_id', boss.id)
    .limit(1)
    .maybeSingle();
  if (existing) return 0;
  await service.from('boss_rewards').insert(rows);
  return rows.length;
}

/**
 * Claim a pending reward into the character's inventory (XP + gold + trophy item).
 * Returns the applied deltas so the UI can show a toast.
 */
export async function claimReward(
  service: SupabaseClient,
  character: CharacterRow,
  rewardId: string,
): Promise<
  | { error: string }
  | {
      reward_xp: number;
      reward_gold: number;
      item_id: string | null;
      item_quantity: number;
      new_level?: number;
    }
> {
  const { data: reward } = await service
    .from('boss_rewards')
    .select('*')
    .eq('id', rewardId)
    .eq('character_id', character.id)
    .eq('claimed', false)
    .maybeSingle();
  if (!reward) return { error: 'Reward not found or already claimed.' };
  const r = reward as {
    id: string;
    reward_xp: number;
    reward_gold: number;
    item_id: string | null;
    item_quantity: number;
  };

  // Mark claimed first to avoid double-grant on retry.
  const { error: claimError } = await service
    .from('boss_rewards')
    .update({ claimed: true })
    .eq('id', r.id)
    .eq('claimed', false);
  if (claimError) return { error: claimError.message };

  const now = new Date();
  const { entitlements, boosts } = await loadPremiumContext(service, character.user_id, now);
  const flags = buildPremiumLootFlags(entitlements?.premium_expires_at ?? null, boosts, now);
  const xpMult = computePveXpMultiplier(flags);
  const lootMult = computePveLootMultiplier(flags);
  const rewardXp = Math.max(0, Math.floor(r.reward_xp * xpMult));
  const rewardGold = scaleGoldDrop(r.reward_gold, lootMult);
  const rewardQty =
    r.item_id == null ? 0 : Math.max(0, scaleLootQuantity(r.item_quantity, lootMult));

  // Apply XP + gold (Premium PvE multipliers — same stack as hunts; arena unchanged).
  const newExp = Number(character.experience) + rewardXp;
  let newLevel = character.level;
  while (newLevel < 200 && newExp >= expForLevel(newLevel + 1)) newLevel++;
  await service
    .from('characters')
    .update({
      experience: newExp,
      level: newLevel,
      gold: character.gold + rewardGold,
      updated_at: new Date().toISOString(),
    })
    .eq('id', character.id);

  // Drop trophy item into inventory if any.
  if (r.item_id) {
    const { data: rewardItem } = await service
      .from('items')
      .select('*')
      .eq('id', r.item_id)
      .maybeSingle();
    const item = rewardItem as Parameters<typeof rollItemRarity>[0] | null;
    const rarity = item && isRarityEligibleItem(item)
      ? rollItemRarity(item, Math.random, { allowWorldEnding: true, worldEndingChance: 0.01 })
      : null;
    if (rarity) {
      for (let i = 0; i < rewardQty; i++) {
        await service
          .from('inventory')
          .insert({
            character_id: character.id,
            item_id: r.item_id,
            quantity: 1,
            equipped_slot: null,
            rarity,
          });
      }
    } else {
    const { data: existing } = await service
      .from('inventory')
      .select('id, quantity')
      .eq('character_id', character.id)
      .eq('item_id', r.item_id)
      .is('equipped_slot', null)
      .maybeSingle();
    if (existing) {
      const row = existing as { id: string; quantity: number };
      await service
        .from('inventory')
        .update({ quantity: row.quantity + rewardQty })
        .eq('id', row.id);
    } else {
      await service
        .from('inventory')
        .insert({
          character_id: character.id,
          item_id: r.item_id,
          quantity: rewardQty,
          equipped_slot: null,
        });
    }
    }
  }

  return {
    reward_xp: rewardXp,
    reward_gold: rewardGold,
    item_id: r.item_id,
    item_quantity: rewardQty,
    new_level: newLevel !== character.level ? newLevel : undefined,
  };
}
