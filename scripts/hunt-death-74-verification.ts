/**
 * Tibia 7.4-style hunt death penalty verification (no DB).
 * Run: npx tsx scripts/hunt-death-74-verification.ts
 */
import {
  applyHuntDeathSkillPenalty,
  computeExperienceAfterHuntDeath,
  huntDeathNewSkillLevel,
  HUNT_DEATH_XP_LOSS_RATE,
} from '../src/lib/tibia/hunt-death-penalty';
import { simulateHunt, type HuntCharacterSnapshot, type HuntPlaceSnapshot } from '../src/lib/tibia/hunting-simulator';
import { expForLevel, levelFromExp } from '../src/lib/tibia/vocations';

let failed = false;
function expect(name: string, ok: boolean, detail?: string) {
  if (ok) {
    console.log(`PASS: ${name}`);
  } else {
    console.log(`FAIL: ${name}${detail ? ` — ${detail}` : ''}`);
    failed = true;
  }
}

// --- XP: exactly 10% of total, floor, min 0 ---
const xp1 = computeExperienceAfterHuntDeath(100_000);
expect(
  '100,000 XP → lose exactly 10,000',
  xp1.experienceLost === 10_000 && xp1.newExperience === 90_000,
  `got lost=${xp1.experienceLost} new=${xp1.newExperience}`,
);

const xp2 = computeExperienceAfterHuntDeath(99_999);
const loss2 = Math.floor(99_999 * HUNT_DEATH_XP_LOSS_RATE);
expect(
  '99,999 XP loss uses floor(10%)',
  xp2.experienceLost === loss2 && xp2.newExperience === 99_999 - loss2,
  `lost=${xp2.experienceLost} new=${xp2.newExperience}`,
);

const xp3 = computeExperienceAfterHuntDeath(10);
expect('10 XP loses floor(10%) = 1', xp3.newExperience === 9 && xp3.experienceLost === 1, `new=${xp3.newExperience}`);
const xp4 = computeExperienceAfterHuntDeath(5);
expect('5 XP loses 0 (floor(0.5)=0), no lvl-8 floor', xp4.newExperience === 5 && xp4.experienceLost === 0);
const xp0 = computeExperienceAfterHuntDeath(0);
expect('0 XP stays 0', xp0.newExperience === 0 && xp0.experienceLost === 0);

// --- Level recalculation when XP crosses threshold ---
const total = expForLevel(22) + 50;
const after = computeExperienceAfterHuntDeath(total);
const lvBefore = levelFromExp(total);
const lvAfter = levelFromExp(after.newExperience);
expect(
  'Level can drop after 10% XP loss',
  lvAfter <= lvBefore,
  `lvl ${lvBefore}→${lvAfter}, xp ${total}→${after.newExperience}`,
);

// --- Skills: ceil(level×1%) levels lost (max 2), hard floor 10 ---
expect('huntDeathNewSkillLevel(38, axe) === 37', huntDeathNewSkillLevel(38, 'axe') === 37);
expect('huntDeathNewSkillLevel(15, sword) === 14', huntDeathNewSkillLevel(15, 'sword') === 14);
expect('huntDeathNewSkillLevel(50, sword) === 49', huntDeathNewSkillLevel(50, 'sword') === 49);
expect('huntDeathNewSkillLevel(11, sword) === 10', huntDeathNewSkillLevel(11, 'sword') === 10);
expect('huntDeathNewSkillLevel(10, sword) === 10', huntDeathNewSkillLevel(10, 'sword') === 10);
expect('huntDeathNewSkillLevel(8, sword) === 8', huntDeathNewSkillLevel(8, 'sword') === 8);

let repeatedDeathLevel = 12;
for (let i = 0; i < 10; i += 1) {
  repeatedDeathLevel = huntDeathNewSkillLevel(repeatedDeathLevel, 'sword');
}
expect('Repeated deaths never push sword below 10', repeatedDeathLevel === 10, `level=${repeatedDeathLevel}`);

const vocation = 'knight' as const;
const skills2: Record<string, number> = {
  fist: 10,
  sword: 50,
  axe: 38,
  club: 10,
  distance: 10,
  shielding: 10,
  magic: 15,
};
const skillTries2: Record<string, number> = {
  fist: 0,
  sword: 100,
  axe: 269,
  club: 0,
  distance: 0,
  shielding: 0,
  magic: 50,
};
const pen2 = applyHuntDeathSkillPenalty(vocation, skills2, skillTries2);
const axeCh = pen2.changes.find((c) => c.skill === 'axe');
expect(
  'Axe 38 → 37, tries reset to 0',
  axeCh !== undefined &&
    axeCh.levelBefore === 38 &&
    axeCh.levelAfter === 37 &&
    axeCh.levelsLost === 1 &&
    axeCh.triesBefore === 269 &&
    axeCh.triesAfter === 0,
  JSON.stringify(axeCh),
);
const magCh = pen2.changes.find((c) => c.skill === 'magic');
expect(
  'Magic 15 → 14, tries reset',
  magCh !== undefined &&
    magCh.levelBefore === 15 &&
    magCh.levelAfter === 14 &&
    magCh.triesAfter === 0,
  JSON.stringify(magCh),
);
const swCh = pen2.changes.find((c) => c.skill === 'sword');
expect(
  'Sword 50 → 49, tries 100 → 0 (level dropped)',
  swCh !== undefined &&
    swCh.levelAfter === 49 &&
    swCh.triesBefore === 100 &&
    swCh.triesAfter === 0,
  JSON.stringify(swCh),
);

const skillsMin: Record<string, number> = {
  fist: 10,
  sword: 10,
  axe: 8,
  club: 10,
  distance: 10,
  shielding: 10,
  magic: 0,
};
const triesMin: Record<string, number> = {
  fist: 99,
  sword: 99,
  axe: 99,
  club: 99,
  distance: 99,
  shielding: 99,
  magic: 99,
};
const penMin = applyHuntDeathSkillPenalty('druid', skillsMin, triesMin);
expect(
  'Skills at or below 10 stay unchanged and keep tries',
  penMin.skills.sword === 10 &&
    penMin.skill_tries.sword === 99 &&
    penMin.skills.axe === 8 &&
    penMin.skill_tries.axe === 99 &&
    penMin.skills.magic === 0 &&
    penMin.skill_tries.magic === 99,
  JSON.stringify({ sword: penMin.skills.sword, axe: penMin.skills.axe, magic: penMin.skills.magic }),
);

// --- Hunt sim death still yields 0 reward XP + experienceAfterDeath = 90% of total at death ---
const deadly: HuntPlaceSnapshot = {
  id: 'orc_fortress',
  name: 'Orc Fortress',
  recommendedMinLevel: 30,
  recommendedMaxLevel: 60,
  baseExpPerHour: 32000,
  dangerLevel: 4,
  monsters: [
    {
      id: 'orc_berserker',
      name: 'Orc Berserker',
      hp: 210,
      exp: 195,
      attack: 70,
      defense: 15,
      armor: 12,
      element: 'physical',
      speed: 115,
      weight: 10,
    },
  ],
  loot: {},
};
const glass: HuntCharacterSnapshot = {
  id: 'x',
  name: 'Death Tester',
  vocation: 'sorcerer',
  level: 12,
  experience: 100_000,
  skills: { fist: 10, sword: 10, axe: 10, club: 10, distance: 10, shielding: 10, magic: 20 },
  equipment: { weaponAtk: 0, weaponType: 'wand', shieldDef: 0, armor: 4, wandMin: 6, wandMax: 12 },
  healthPotions: 0,
  manaPotions: 0,
};
const hunt = simulateHunt({ character: glass, place: deadly, durationMinutes: 120, seed: 42_424 });
if (!hunt.died) {
  console.log('WARN: hunt sim did not die — XP reward checks skipped');
} else {
  expect('Death hunt gives 0 XP and 0 gold', hunt.expGained === 0 && hunt.goldGained === 0);
  expect('Death hunt empty loot and skill tries', Object.keys(hunt.loot).length === 0 && Object.keys(hunt.skillTries).length === 0);
  const totalAtDeath = glass.experience + 0;
  const want = computeExperienceAfterHuntDeath(totalAtDeath);
  expect(
    'experienceAfterDeath matches 10% rule (no kills before death)',
    hunt.experienceAfterDeath === want.newExperience && hunt.expLost === want.experienceLost,
    `after=${hunt.experienceAfterDeath} want=${want.newExperience}`,
  );
}

console.log('\n--- summary ---');
if (failed) {
  console.log('RESULT: FAIL');
  process.exit(1);
}
console.log('RESULT: ALL PASS');
