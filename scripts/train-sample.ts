import {
  simulateTraining,
  type TrainingSnapshot,
} from '../src/lib/tibia/training-simulator';
import { skillTriesNeeded } from '../src/lib/tibia/formulas';

function run(label: string, snap: TrainingSnapshot, minutes: number, seed: number) {
  const res = simulateTraining({ character: snap, durationMinutes: minutes, seed });
  const needed = skillTriesNeeded(res.endSkill, res.skill);
  const pct = Math.floor((res.endTries / needed) * 100);
  console.log('\n============================');
  console.log(label);
  console.log('============================');
  console.log(`Skill: ${res.skill}`);
  console.log(`Duration: ${minutes} min`);
  console.log(`Tries gained: ${res.triesGained}`);
  console.log(`Skill: ${res.startSkill} → ${res.endSkill}`);
  console.log(`Progress to ${res.endSkill + 1}: ${pct}% (${res.endTries}/${needed})`);
  console.log(`Log entries: ${res.log.length}`);
  console.log('Tail:');
  for (const e of res.log.slice(-6)) {
    console.log(`  [${String(e.t).padStart(4, '0')}s] ${e.message}`);
  }
}

const knight: TrainingSnapshot = {
  id: 'k1',
  name: 'Olric',
  vocation: 'knight',
  level: 20,
  skills: { fist: 10, sword: 45, axe: 10, club: 10, distance: 10, shielding: 30, magic: 0 },
  skillTries: { sword: 0 },
  weaponType: 'sword',
  maxMana: 75,
};

const paladin: TrainingSnapshot = {
  id: 'p1',
  name: 'Elara',
  vocation: 'paladin',
  level: 30,
  skills: { fist: 10, sword: 10, axe: 10, club: 10, distance: 55, shielding: 35, magic: 10 },
  skillTries: { distance: 0 },
  weaponType: 'distance',
  maxMana: 320,
};

const sorcerer: TrainingSnapshot = {
  id: 's1',
  name: 'Zelos',
  vocation: 'sorcerer',
  level: 25,
  skills: { fist: 10, sword: 10, axe: 10, club: 10, distance: 10, shielding: 15, magic: 18 },
  skillTries: { magic: 0 },
  weaponType: 'wand',
  maxMana: 450,
};

run('Lvl 20 Knight · Sword 45 · 60 min', knight, 60, 111);
run('Lvl 30 Paladin · Distance 55 · 30 min', paladin, 30, 222);
run('Lvl 25 Sorcerer · Magic 18 · 60 min', sorcerer, 60, 333);
run('Lvl 20 Knight · Sword 45 · 4 h', knight, 240, 444);
