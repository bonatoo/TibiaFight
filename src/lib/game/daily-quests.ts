/**
 * Daily Quests subsystem.
 *
 * Quests reset every UTC day. We keep a static catalogue in `daily_quests`
 * and pick a deterministic 4-quest rotation per day so every player sees
 * the same set (plus an optional vocation-specific quest filtered to the
 * caller). Progress is stored per-character per-day.
 */

import type { SupabaseClient } from '@supabase/supabase-js';
import type { Vocation } from '@/lib/tibia/vocations';

export type QuestMetric =
  | 'wins'
  | 'damage'
  | 'win_vocation'
  | 'fights'
  | 'win_streak'
  | 'hunt_kills'
  | 'hunt_damage'
  | 'hunt_sessions';

export interface DailyQuestRow {
  id: string;
  name: string;
  description: string;
  target: number;
  reward_xp: number;
  reward_gold: number;
  metric: QuestMetric;
  metric_value: string | null;
  vocation_filter: string | null;
}

export interface DailyProgressRow {
  id: string;
  character_id: string;
  quest_id: string;
  quest_date: string;
  progress: number;
  claimed: boolean;
  updated_at: string;
}

export interface QuestWithProgress {
  quest: DailyQuestRow;
  progress: number;
  claimed: boolean;
  completed: boolean;
}

export const FIRST_WIN_XP_BONUS = 1000;
export const FIRST_WIN_GOLD_BONUS = 250;

export const QUESTS_PER_DAY = 4;

/** Returns today's UTC date as `YYYY-MM-DD`. */
export function utcDateString(date: Date = new Date()): string {
  return date.toISOString().slice(0, 10);
}

/** 32-bit hash of a string used as the daily seed. */
function hashString(str: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * Picks `count` deterministic quests from the catalogue for the given UTC
 * date. Ensures a vocation-specific quest is picked first (if any matches
 * the player's vocation), then fills the remaining slots from generic
 * quests using a date-seeded RNG.
 */
export function pickDailyQuests(
  catalogue: DailyQuestRow[],
  vocation: Vocation,
  date: string,
  count: number = QUESTS_PER_DAY,
): DailyQuestRow[] {
  const eligible = catalogue.filter(
    (q) => q.vocation_filter == null || q.vocation_filter === vocation,
  );
  const shuffled = [...eligible].sort((a, b) => {
    const ha = hashString(a.id + ':' + date);
    const hb = hashString(b.id + ':' + date);
    return ha - hb;
  });

  // Prefer 1 vocation-flavoured win_vocation quest if available, then 1 fight
  // quest, 1 damage quest, then remaining wins to keep variety.
  const picks: DailyQuestRow[] = [];
  const used = new Set<string>();

  function pickFirstByPredicate(pred: (q: DailyQuestRow) => boolean) {
    const found = shuffled.find((q) => !used.has(q.id) && pred(q));
    if (found) {
      picks.push(found);
      used.add(found.id);
    }
  }

  pickFirstByPredicate((q) => q.metric === 'win_vocation');
  pickFirstByPredicate((q) => q.metric === 'fights');
  pickFirstByPredicate((q) => q.metric === 'damage');
  pickFirstByPredicate((q) => q.metric === 'wins');

  // Fill any remaining slots from the deterministic shuffle.
  for (const q of shuffled) {
    if (picks.length >= count) break;
    if (!used.has(q.id)) {
      picks.push(q);
      used.add(q.id);
    }
  }

  return picks.slice(0, count);
}

interface SupabaseLike {
  from: SupabaseClient['from'];
}

/**
 * Returns today's quests for a character, hydrated with their stored
 * progress (or zeros if no row yet exists).
 */
export async function getTodayQuestsForCharacter(
  client: SupabaseLike,
  characterId: string,
  vocation: Vocation,
  today: string = utcDateString(),
): Promise<QuestWithProgress[]> {
  const { data: catalogue } = await client.from('daily_quests').select('*');
  if (!catalogue) return [];
  const list = catalogue as DailyQuestRow[];

  const picks = pickDailyQuests(list, vocation, today);

  const { data: progressRows } = await client
    .from('daily_progress')
    .select('*')
    .eq('character_id', characterId)
    .eq('quest_date', today);
  const progressList = (progressRows ?? []) as DailyProgressRow[];
  const byQuestId = new Map(progressList.map((p) => [p.quest_id, p]));

  return picks.map((quest) => {
    const row = byQuestId.get(quest.id);
    const progress = row?.progress ?? 0;
    const claimed = row?.claimed ?? false;
    return {
      quest,
      progress: Math.min(progress, quest.target),
      claimed,
      completed: progress >= quest.target,
    };
  });
}

export interface BattleOutcomeForQuests {
  won: boolean;
  damageDealt: number;
  opponentVocation: Vocation;
}

export interface QuestProgressUpdate {
  questId: string;
  delta: number;
  reset?: boolean; // for win_streak losses
}

/**
 * Computes the list of progress updates a single battle should generate
 * against today's active quest set. Pure function — no DB.
 */
export function computeQuestProgress(
  active: QuestWithProgress[],
  outcome: BattleOutcomeForQuests,
): QuestProgressUpdate[] {
  const updates: QuestProgressUpdate[] = [];
  for (const { quest } of active) {
    switch (quest.metric) {
      case 'fights':
        updates.push({ questId: quest.id, delta: 1 });
        break;
      case 'wins':
        if (outcome.won) updates.push({ questId: quest.id, delta: 1 });
        break;
      case 'win_vocation':
        if (outcome.won && quest.metric_value === outcome.opponentVocation) {
          updates.push({ questId: quest.id, delta: 1 });
        }
        break;
      case 'damage':
        if (outcome.damageDealt > 0) {
          updates.push({ questId: quest.id, delta: outcome.damageDealt });
        }
        break;
      case 'win_streak':
        if (outcome.won) updates.push({ questId: quest.id, delta: 1 });
        else updates.push({ questId: quest.id, delta: 0, reset: true });
        break;
      // Hunting metrics: only updated by computeHuntQuestProgress, never by arena.
      case 'hunt_kills':
      case 'hunt_damage':
      case 'hunt_sessions':
        break;
    }
  }
  return updates;
}

export interface HuntOutcomeForQuests {
  monstersKilled: number;
  damageDealt: number;
}

/**
 * Same shape as `computeQuestProgress` but for completed hunting sessions.
 * Each finished hunt contributes once to `hunt_sessions`, plus its kill /
 * damage totals.
 */
export function computeHuntQuestProgress(
  active: QuestWithProgress[],
  outcome: HuntOutcomeForQuests,
): QuestProgressUpdate[] {
  const updates: QuestProgressUpdate[] = [];
  for (const { quest } of active) {
    switch (quest.metric) {
      case 'hunt_kills':
        if (outcome.monstersKilled > 0)
          updates.push({ questId: quest.id, delta: outcome.monstersKilled });
        break;
      case 'hunt_damage':
        if (outcome.damageDealt > 0)
          updates.push({ questId: quest.id, delta: outcome.damageDealt });
        break;
      case 'hunt_sessions':
        updates.push({ questId: quest.id, delta: 1 });
        break;
      default:
        break;
    }
  }
  return updates;
}

/**
 * Persists the computed updates to `daily_progress`, upserting each row.
 * Uses the service-role client so RLS doesn't block inserts.
 */
export async function applyQuestProgress(
  client: SupabaseLike,
  characterId: string,
  updates: QuestProgressUpdate[],
  today: string = utcDateString(),
): Promise<void> {
  if (updates.length === 0) return;

  const { data: existingRows } = await client
    .from('daily_progress')
    .select('quest_id, progress, claimed')
    .eq('character_id', characterId)
    .eq('quest_date', today)
    .in('quest_id', updates.map((u) => u.questId));

  const existing = new Map(
    ((existingRows ?? []) as Pick<DailyProgressRow, 'quest_id' | 'progress' | 'claimed'>[]).map(
      (r) => [r.quest_id, r],
    ),
  );

  const upserts = updates.map((u) => {
    const cur = existing.get(u.questId);
    const newProgress = u.reset ? 0 : (cur?.progress ?? 0) + u.delta;
    return {
      character_id: characterId,
      quest_id: u.questId,
      quest_date: today,
      progress: newProgress,
      claimed: cur?.claimed ?? false,
      updated_at: new Date().toISOString(),
    };
  });

  await client
    .from('daily_progress')
    .upsert(upserts, { onConflict: 'character_id,quest_id,quest_date' });
}

export interface FirstWinBonus {
  awarded: boolean;
  xp: number;
  gold: number;
}

/**
 * Returns whether the *current* victory should grant a "first win of the
 * day" bonus, based on the character's `last_first_win_date`. Caller is
 * responsible for persisting `last_first_win_date = today` when awarded.
 */
export function shouldAwardFirstWin(
  lastFirstWinDate: string | null,
  today: string = utcDateString(),
): FirstWinBonus {
  if (lastFirstWinDate === today) {
    return { awarded: false, xp: 0, gold: 0 };
  }
  return { awarded: true, xp: FIRST_WIN_XP_BONUS, gold: FIRST_WIN_GOLD_BONUS };
}
