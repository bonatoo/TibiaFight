/**
 * Idle skill-training simulator.
 *
 * Pure deterministic function. Given a character's vocation + current skills +
 * a duration, returns the number of tries gained and a rolling log of events.
 * Rate is calibrated so a 1-hour session yields ~80-120 tries on the main
 * trainable skill, matching Tibia 7.4-era offline trainer behaviour.
 */

import type { Vocation } from './vocations';
import type { TrainableSkill } from './formulas';
import { skillTriesNeeded, SHIELDING_PARALLEL_SKILLS } from './formulas';
import { makeRng } from './combat';

export type TrainingLogKind = 'system' | 'attempt' | 'level_up';

export interface TrainingLogEntry {
  t: number; // seconds into session
  kind: TrainingLogKind;
  message: string;
  skillAfter?: number;
}

export interface TrainingSnapshot {
  id: string;
  name: string;
  vocation: Vocation;
  level: number;
  skills: {
    fist: number;
    sword: number;
    axe: number;
    club: number;
    distance: number;
    shielding: number;
    magic: number;
  };
  skillTries: Record<string, number>;
  /** Which weapon the knight is holding — selects sword/axe/club track. */
  weaponType: 'sword' | 'axe' | 'club' | 'fist' | 'distance' | 'wand' | 'rod';
  /** Max mana for caster pacing; ignored for non-casters. */
  maxMana: number;
}

export interface TrainingSessionResult {
  skill: TrainableSkill;
  triesGained: number;
  startSkill: number;
  endSkill: number;
  startTries: number;
  endTries: number;
  log: TrainingLogEntry[];
  totalSeconds: number;
  /**
   * Parallel Shielding progress earned this session. Populated only when the
   * main trained skill is sword/axe/club/distance (Tibia 7.4-style passive
   * Shielding gain). `null` when Shielding did not train in parallel.
   */
  shielding: {
    triesGained: number;
    startSkill: number;
    endSkill: number;
    startTries: number;
    endTries: number;
  } | null;
}

/** Resolve the vocation's primary trainable skill given its current loadout. */
export function resolveTrainingSkill(snap: TrainingSnapshot): TrainableSkill {
  switch (snap.vocation) {
    case 'knight': {
      const t = snap.weaponType;
      if (t === 'axe') return 'axe';
      if (t === 'club') return 'club';
      if (t === 'sword') return 'sword';
      // Fallback: pick the highest of sword/axe/club (knight is training
      // something even without a weapon equipped).
      const picks: TrainableSkill[] = ['sword', 'axe', 'club', 'fist'];
      return picks.reduce((best, cur) =>
        snap.skills[cur] > snap.skills[best] ? cur : best,
      picks[0]);
    }
    case 'paladin':
      return 'distance';
    case 'sorcerer':
    case 'druid':
      return 'magic';
  }
}

/**
 * Training rate (in seconds per try). Calibrated for ~100 tries/hour on
 * melee/distance, slightly slower for magic (mana-gated casts).
 */
function secondsPerTry(skill: TrainableSkill): number {
  if (skill === 'magic') return 45; // mana-gated; ~80/h
  return 30; // melee/distance; ~120/h
}

function flavourText(skill: TrainableSkill, rng: () => number): string {
  const meleeLines = [
    'You swing at the training dummy.',
    'You strike the dummy squarely.',
    'Your weapon thuds into the dummy.',
    'The dummy rocks on its post.',
  ];
  const distanceLines = [
    'You loose an arrow at the target.',
    'Your bolt lands in the bullseye.',
    'Your shot grazes the target\'s edge.',
    'You notch another arrow.',
  ];
  const magicLines = [
    'You intone "exura" to focus your magic.',
    'You channel mana through your wand.',
    'You recite a training cantrip.',
    'Arcane sparks ripple off your rod.',
  ];
  let pool: string[];
  if (skill === 'magic') pool = magicLines;
  else if (skill === 'distance') pool = distanceLines;
  else pool = meleeLines;
  return pool[Math.floor(rng() * pool.length)];
}

export interface SimulateTrainingInput {
  character: TrainingSnapshot;
  durationMinutes: number;
  seed: number;
}

export function simulateTraining(input: SimulateTrainingInput): TrainingSessionResult {
  const { character, durationMinutes, seed } = input;
  const totalSeconds = Math.max(60, durationMinutes * 60);
  const rng = makeRng(seed);
  const skill = resolveTrainingSkill(character);

  const log: TrainingLogEntry[] = [];
  let currentSkill = character.skills[skill];
  let tries = character.skillTries[skill] ?? 0;
  let triesGained = 0;

  // Parallel Shielding tracker — only active for sword/axe/club/distance.
  const trainsShielding = SHIELDING_PARALLEL_SKILLS.has(skill);
  const shStartSkill = character.skills.shielding;
  const shStartTries = character.skillTries.shielding ?? 0;
  let shSkill = shStartSkill;
  let shTries = shStartTries;
  let shGained = 0;

  log.push({
    t: 0,
    kind: 'system',
    message: `${character.name} begins training ${labelFor(skill)}.`,
  });
  if (trainsShielding) {
    log.push({
      t: 0,
      kind: 'system',
      message: `Shielding trains in parallel with ${labelFor(skill)}.`,
    });
  }

  const perTry = secondsPerTry(skill);
  let t = 0;
  // First attempt happens roughly halfway into the first tick so the log
  // looks lively right away.
  t += Math.max(2, Math.floor(perTry * 0.4));

  // Only a sample of the attempts are logged (every ~5 tries) so we don't
  // spam the log buffer for long sessions.
  const logEvery = 5;

  while (t < totalSeconds) {
    // Spread the next try over `perTry ± 30%` seconds.
    const jitter = perTry * (0.7 + rng() * 0.6);
    t += Math.floor(jitter);
    if (t >= totalSeconds) break;

    triesGained++;
    tries++;

    if (triesGained % logEvery === 0) {
      log.push({ t, kind: 'attempt', message: flavourText(skill, rng) });
    }

    const needed = skillTriesNeeded(currentSkill, skill);
    if (tries >= needed) {
      tries -= needed;
      currentSkill++;
      log.push({
        t,
        kind: 'level_up',
        message: `Your ${labelFor(skill)} skill increased to ${currentSkill}!`,
        skillAfter: currentSkill,
      });
    }

    // Parallel Shielding — same try count, own curve (own base tries).
    if (trainsShielding) {
      shGained++;
      shTries++;
      const shNeeded = skillTriesNeeded(shSkill, 'shielding');
      if (shTries >= shNeeded) {
        shTries -= shNeeded;
        shSkill++;
        log.push({
          t,
          kind: 'level_up',
          message: `Your shielding skill increased to ${shSkill}!`,
          skillAfter: shSkill,
        });
      }
    }
  }

  log.push({
    t: Math.min(t, totalSeconds),
    kind: 'system',
    message: `Training complete. ${triesGained} ${labelFor(skill)} tries gained.`,
  });

  return {
    skill,
    triesGained,
    startSkill: character.skills[skill],
    endSkill: currentSkill,
    startTries: character.skillTries[skill] ?? 0,
    endTries: tries,
    log,
    totalSeconds: Math.min(t, totalSeconds),
    shielding: trainsShielding
      ? {
          triesGained: shGained,
          startSkill: shStartSkill,
          endSkill: shSkill,
          startTries: shStartTries,
          endTries: shTries,
        }
      : null,
  };
}

export function labelFor(skill: TrainableSkill): string {
  switch (skill) {
    case 'sword':
      return 'Sword Fighting';
    case 'axe':
      return 'Axe Fighting';
    case 'club':
      return 'Club Fighting';
    case 'fist':
      return 'Fist Fighting';
    case 'distance':
      return 'Distance Fighting';
    case 'shielding':
      return 'Shielding';
    case 'magic':
      return 'Magic Level';
  }
}
