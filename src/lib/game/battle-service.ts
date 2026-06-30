import 'server-only';

import type { SupabaseClient } from '@supabase/supabase-js';
import {
  buildAiCombatant,
  buildCombatant,
  type CharacterRow,
  type InventoryRow,
} from './character-service';
import { runBattle, applySkillTries } from '@/lib/tibia/combat';
import type { RuneId } from '@/lib/tibia/runes';
import { arenaXpAward } from '@/lib/tibia/formulas';
import { levelFromExp, maxHp, maxMana, type Vocation } from '@/lib/tibia/vocations';
import {
  applyQuestProgress,
  computeQuestProgress,
  getTodayQuestsForCharacter,
  shouldAwardFirstWin,
  utcDateString,
  type QuestProgressUpdate,
} from './daily-quests';

/** Arena resolves XP/gold via `arenaXpAward` — without Premium hunt multipliers (PvE-only perks). */

const RUNE_IDS = ['ih_rune', 'uh_rune', 'hmm_rune', 'sd_rune', 'gfb_rune'] as const;
type RuneCounts = Partial<Record<RuneId, number>>;

export interface ResolvedBattle {
  session_id: string | null;
  result: ReturnType<typeof runBattle>;
  attacker: {
    id: string;
    name: string;
    vocation: Vocation;
    level: number;
  };
  defender: {
    id: string;
    name: string;
    vocation: Vocation;
    level: number;
  };
  rewards: {
    xp_attacker: number;
    xp_defender: number;
    gold_attacker: number;
    leveled_up: boolean;
    new_level: number;
    first_win_bonus: { awarded: boolean; xp: number; gold: number };
    damage_dealt: number;
    quest_progress: QuestProgressUpdate[];
    /** Runes the winner pulled off the loser (only for PvP, real defender). */
    runes_won_from_opponent: RuneCounts;
    /** Runes the loser dropped (== runes_won_from_opponent when there is one). */
    runes_lost_to_opponent: RuneCounts;
  };
  battle_log_id: string | null;
}

/**
 * Runs a full battle between an attacker (acting player) and defender, then
 * persists every side-effect: character XP/gold/HP/skills, opponent stats,
 * potion inventory decrement, battle log row, daily-quest progress, and the
 * first-win-of-the-day bonus.
 *
 * High-stakes rune economy (PvP only):
 *   - Both sides' *used* runes are deducted from their inventory.
 *   - On a clean win/loss, the loser also drops *all unused* runes; those
 *     unused runes go into the winner's inventory. Draws and AI matches use
 *     the lighter "used only" rule.
 *
 * A `battle_sessions` row is written so attacker AND defender can replay the
 * same canonical log live (both clients poll/subscribe by session id).
 */
export async function resolveAndPersistBattle(
  service: SupabaseClient,
  attacker: CharacterRow,
  defender: CharacterRow,
  attackerInventory: InventoryRow[],
  defenderInventory: InventoryRow[] | null,
): Promise<ResolvedBattle> {
  const attackerCombatant = buildCombatant(attacker, attackerInventory);
  const defenderCombatant = defender.is_ai
    ? buildAiCombatant(defender)
    : buildCombatant(defender, defenderInventory ?? []);

  // Snapshot rune counts before the fight — used afterwards for the
  // winner-takes-all rune transfer.
  const attackerRuneSnap = snapshotRunes(attackerInventory);
  const defenderRuneSnap = defender.is_ai
    ? ({} as RuneCounts)
    : snapshotRunes(defenderInventory ?? []);

  const result = runBattle(attackerCombatant, defenderCombatant);
  const award = arenaXpAward({ level: attacker.level }, { level: defender.level });

  const meWon = result.winnerId === attacker.id;
  let xpAttacker = meWon ? award.winnerXp : award.loserXp;
  const xpDefender = meWon ? award.loserXp : award.winnerXp;
  let goldAttacker = meWon ? award.gold : 0;

  const today = utcDateString();
  const firstWin = meWon
    ? shouldAwardFirstWin(attacker.last_first_win_date ?? null, today)
    : { awarded: false, xp: 0, gold: 0 };
  if (firstWin.awarded) {
    xpAttacker += firstWin.xp;
    goldAttacker += firstWin.gold;
  }

  const defenderMaxHp = maxHp(defender.vocation as Vocation, defender.level);
  const defenderFinalHp = result.finalHp[defender.id] ?? defenderMaxHp;
  const damageDealt = Math.max(0, defenderMaxHp - defenderFinalHp);

  const newSkillsState = applySkillTries(
    attacker.vocation,
    attacker.skills as Record<string, number>,
    attacker.skill_tries as Record<string, number>,
    result.skillGains[attacker.id] ?? {},
  );

  const newExp = attacker.experience + xpAttacker;
  const newLevel = levelFromExp(newExp);
  const leveledUp = newLevel > attacker.level;
  const newGold = attacker.gold + goldAttacker;

  await service
    .from('characters')
    .update({
      experience: newExp,
      level: newLevel,
      gold: newGold,
      skills: newSkillsState.skills,
      skill_tries: newSkillsState.tries,
      hp_current: leveledUp ? maxHp(attacker.vocation as Vocation, newLevel) : attacker.hp_current,
      mana_current: leveledUp
        ? maxMana(attacker.vocation as Vocation, newLevel)
        : attacker.mana_current,
      wins: meWon ? attacker.wins + 1 : attacker.wins,
      losses: !meWon && result.winnerId !== null ? attacker.losses + 1 : attacker.losses,
      last_first_win_date: firstWin.awarded ? today : attacker.last_first_win_date,
      updated_at: new Date().toISOString(),
    })
    .eq('id', attacker.id);

  if (!defender.is_ai) {
    const oppNewExp = defender.experience + xpDefender;
    const oppNewLevel = levelFromExp(oppNewExp);
    const oppLeveled = oppNewLevel > defender.level;
    await service
      .from('characters')
      .update({
        experience: oppNewExp,
        level: oppNewLevel,
        wins: !meWon && result.winnerId !== null ? defender.wins + 1 : defender.wins,
        losses: meWon ? defender.losses + 1 : defender.losses,
        hp_current: oppLeveled
          ? maxHp(defender.vocation as Vocation, oppNewLevel)
          : defender.hp_current,
        mana_current: oppLeveled
          ? maxMana(defender.vocation as Vocation, oppNewLevel)
          : defender.mana_current,
        updated_at: new Date().toISOString(),
      })
      .eq('id', defender.id);
  }

  // -- Potion decrement (attacker side; defender potions are AI flavour) --
  await decrementPotion(service, attackerInventory, 'strong_health_potion', attackerCombatant.healthPotions);
  await decrementPotion(service, attackerInventory, 'strong_mana_potion', attackerCombatant.manaPotions);

  // -- Rune logistics --
  const usedAttacker = (result.runesUsed?.[attacker.id] ?? {}) as RuneCounts;
  const usedDefender = (result.runesUsed?.[defender.id] ?? {}) as RuneCounts;
  let runesWonFromOpponent: RuneCounts = {};
  let runesLostToOpponent: RuneCounts = {};

  const isPvP = !defender.is_ai && defenderInventory !== null;
  const hasWinner = result.winnerId !== null;

  if (isPvP && hasWinner) {
    // Determine winner / loser rows + snapshots.
    const winner = meWon ? attacker : defender;
    const loser = meWon ? defender : attacker;
    const winnerInv = meWon ? attackerInventory : (defenderInventory ?? []);
    const loserSnap = meWon ? defenderRuneSnap : attackerRuneSnap;
    const winnerUsed = meWon ? usedAttacker : usedDefender;

    // Winner's used runes are spent normally.
    await consumeRunes(service, winnerInv, winnerUsed);

    // Loser drops EVERYTHING (used + unused). Easiest: zero out all rune rows.
    await zeroAllRunes(service, loser.id);

    // Loser's unused runes transfer to the winner.
    const loserUnused: RuneCounts = {};
    for (const id of RUNE_IDS) {
      const had = loserSnap[id] ?? 0;
      const used = (meWon ? usedDefender[id] : usedAttacker[id]) ?? 0;
      const left = Math.max(0, had - used);
      if (left > 0) loserUnused[id] = left;
    }
    if (Object.keys(loserUnused).length > 0) {
      await addRunesToCharacter(service, winner.id, loserUnused);
    }
    runesWonFromOpponent = meWon ? loserUnused : {};
    runesLostToOpponent = meWon ? {} : loserUnused;
  } else {
    // AI fight or a draw — just decrement the used runes from each real side.
    await consumeRunes(service, attackerInventory, usedAttacker);
    if (defenderInventory && !defender.is_ai) {
      await consumeRunes(service, defenderInventory, usedDefender);
    }
  }

  const { data: logRow } = await service
    .from('battle_logs')
    .insert({
      attacker_id: attacker.id,
      defender_id: defender.id,
      winner_id: result.winnerId,
      rounds: result.rounds,
      xp_attacker: xpAttacker,
      xp_defender: xpDefender,
      gold_attacker: goldAttacker,
    })
    .select('id')
    .maybeSingle();

  let questProgressApplied: QuestProgressUpdate[] = [];
  try {
    const todayQuests = await getTodayQuestsForCharacter(
      service,
      attacker.id,
      attacker.vocation as Vocation,
      today,
    );
    questProgressApplied = computeQuestProgress(todayQuests, {
      won: meWon,
      damageDealt,
      opponentVocation: defender.vocation as Vocation,
    });
    await applyQuestProgress(service, attacker.id, questProgressApplied, today);
  } catch (err) {
    console.error('daily quest update failed', err);
  }

  // -- Shared battle session row (so attacker and defender can both replay) --
  const rewardsPayload = {
    xp_attacker: xpAttacker,
    xp_defender: xpDefender,
    gold_attacker: goldAttacker,
    leveled_up: leveledUp,
    new_level: newLevel,
    first_win_bonus: firstWin,
    damage_dealt: damageDealt,
    quest_progress: questProgressApplied,
    runes_won_from_opponent: runesWonFromOpponent,
    runes_lost_to_opponent: runesLostToOpponent,
  };

  const runeTransfer = isPvP && hasWinner
    ? {
        to_winner: meWon ? runesWonFromOpponent : runesLostToOpponent,
        winner_id: result.winnerId,
      }
    : {};

  const { data: sessionRow } = await service
    .from('battle_sessions')
    .insert({
      attacker_id: attacker.id,
      defender_id: defender.id,
      status: 'completed',
      winner_id: result.winnerId,
      total_rounds: result.totalRounds,
      log: result.rounds,
      attacker_snapshot: {
        id: attacker.id,
        name: attacker.name,
        vocation: attacker.vocation,
        level: attacker.level,
      },
      defender_snapshot: {
        id: defender.id,
        name: defender.name,
        vocation: defender.vocation,
        level: defender.level,
        is_ai: defender.is_ai,
      },
      rewards: rewardsPayload,
      rune_transfer: runeTransfer,
      ended_at: new Date().toISOString(),
    })
    .select('id')
    .maybeSingle();

  return {
    session_id: (sessionRow as { id: string } | null)?.id ?? null,
    result,
    attacker: {
      id: attacker.id,
      name: attacker.name,
      vocation: attacker.vocation,
      level: attacker.level,
    },
    defender: {
      id: defender.id,
      name: defender.name,
      vocation: defender.vocation,
      level: defender.level,
    },
    rewards: {
      xp_attacker: xpAttacker,
      xp_defender: xpDefender,
      gold_attacker: goldAttacker,
      leveled_up: leveledUp,
      new_level: newLevel,
      first_win_bonus: firstWin,
      damage_dealt: damageDealt,
      quest_progress: questProgressApplied,
      runes_won_from_opponent: runesWonFromOpponent,
      runes_lost_to_opponent: runesLostToOpponent,
    },
    battle_log_id: (logRow as { id: string } | null)?.id ?? null,
  };
}

// ---------------------------------------------------------------------------
// Inventory helpers
// ---------------------------------------------------------------------------

function snapshotRunes(inv: InventoryRow[]): RuneCounts {
  const out: RuneCounts = {};
  for (const id of RUNE_IDS) {
    const total = inv.filter((i) => i.item.id === id).reduce((s, i) => s + i.quantity, 0);
    if (total > 0) out[id] = total;
  }
  return out;
}

async function decrementPotion(
  service: SupabaseClient,
  inv: InventoryRow[],
  itemId: string,
  remainingAfter: number,
): Promise<void> {
  const had = inv.find((i) => i.item.id === itemId)?.quantity ?? 0;
  const used = had - remainingAfter;
  if (used <= 0) return;
  const row = inv.find((i) => i.item.id === itemId);
  if (!row) return;
  const newQty = row.quantity - used;
  if (newQty <= 0) await service.from('inventory').delete().eq('id', row.id);
  else await service.from('inventory').update({ quantity: newQty }).eq('id', row.id);
}

async function consumeRunes(
  service: SupabaseClient,
  inv: InventoryRow[],
  used: RuneCounts,
): Promise<void> {
  for (const id of RUNE_IDS) {
    let remaining = used[id] ?? 0;
    if (remaining <= 0) continue;
    const stacks = inv.filter((i) => i.item.id === id);
    for (const row of stacks) {
      if (remaining <= 0) break;
      const take = Math.min(remaining, row.quantity);
      const newQty = row.quantity - take;
      if (newQty <= 0) await service.from('inventory').delete().eq('id', row.id);
      else await service.from('inventory').update({ quantity: newQty }).eq('id', row.id);
      remaining -= take;
    }
  }
}

/**
 * Wipes every rune row owned by a character. Used when the loser of a PvP
 * arena fight forfeits their entire backpack of runes.
 */
async function zeroAllRunes(service: SupabaseClient, characterId: string): Promise<void> {
  await service
    .from('inventory')
    .delete()
    .eq('character_id', characterId)
    .in('item_id', RUNE_IDS as readonly string[]);
}

/**
 * Adds rune charges to a character's inventory. If a non-equipped stack of
 * that rune already exists, the quantity is incremented; otherwise a new
 * row is inserted. Equipped slots are left alone.
 */
async function addRunesToCharacter(
  service: SupabaseClient,
  characterId: string,
  runes: RuneCounts,
): Promise<void> {
  for (const id of RUNE_IDS) {
    const qty = runes[id] ?? 0;
    if (qty <= 0) continue;
    const { data: existing } = await service
      .from('inventory')
      .select('id, quantity')
      .eq('character_id', characterId)
      .eq('item_id', id)
      .is('equipped_slot', null)
      .maybeSingle();
    const row = existing as { id: string; quantity: number } | null;
    if (row) {
      await service
        .from('inventory')
        .update({ quantity: row.quantity + qty })
        .eq('id', row.id);
    } else {
      await service
        .from('inventory')
        .insert({ character_id: characterId, item_id: id, quantity: qty });
    }
  }
}
