import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  computePveLootMultiplier,
  computePveXpMultiplier,
  MAX_EFFECTIVE_XP_FLAT_SUM,
  PREMIUM_LOOT_MULT,
} from '@/lib/game/premium-multipliers';
import { depotRowCap, DEPOT_MAX_ROWS_FREE, DEPOT_MAX_ROWS_PREMIUM } from '@/lib/game/premium-limits';

function assertArenaBattleSkipsPremiumMultipliersSource() {
  const battleSrc = readFileSync(join(process.cwd(), 'src/lib/game/battle-service.ts'), 'utf8');
  assert.ok(!battleSrc.includes('computePveXpMultiplier'));
  assert.ok(!battleSrc.includes('computePveLootMultiplier'));
  assert.ok(battleSrc.includes('arenaXpAward'));
}

function testXpCapWithPremiumPlusBoost() {
  const m = computePveXpMultiplier({
    premiumActive: true,
    boostXp7dActive: true,
    boostLoot7dActive: false,
  });
  assert.equal(m, 1 + MAX_EFFECTIVE_XP_FLAT_SUM);
}

function testLootMultiplicative() {
  const m = computePveLootMultiplier({
    premiumActive: true,
    boostXp7dActive: false,
    boostLoot7dActive: true,
  });
  assert.ok(Math.abs(m - PREMIUM_LOOT_MULT * 1.5) < 1e-9);
}

function testPremiumOnlyXp() {
  const m = computePveXpMultiplier({
    premiumActive: true,
    boostXp7dActive: false,
    boostLoot7dActive: false,
  });
  assert.equal(m, 1.5);
}

function testDepotBonusStacksWithPremiumCaps() {
  assert.equal(depotRowCap(false, 0), DEPOT_MAX_ROWS_FREE);
  assert.equal(depotRowCap(true, 0), DEPOT_MAX_ROWS_PREMIUM);
  assert.equal(depotRowCap(false, 100), DEPOT_MAX_ROWS_FREE + 100);
  assert.equal(depotRowCap(true, 250), DEPOT_MAX_ROWS_PREMIUM + 250);
}

testXpCapWithPremiumPlusBoost();
testLootMultiplicative();
testPremiumOnlyXp();
testDepotBonusStacksWithPremiumCaps();
assertArenaBattleSkipsPremiumMultipliersSource();

console.log('premium-multipliers tests passed');
