# Combat Balance Report — multi-level

_Generated: 2026-04-19T12:19:45.877Z • Levels: 50, 100 • 10 000 fights per matchup_

## Level 50

# Combat Balance Report

_Generated: 2026-04-19T12:19:38.705Z • Simulation took 5936 ms_

## Configuration

- **Level:** 50 (both fighters identical level)
- **Fights per matchup:** 10 000
- **Total fights run:** 160 000
- **Vocations:** Knight, Paladin, Sorcerer, Druid
- **Engine:** deterministic Mulberry32 PRNG, base seed `51`
- **Loadout:** standardised mid-game gear per vocation (see `combat-simulator.ts → defaultEquipment`).

## Vocation Summary

| Vocation | Fights | Wins | Losses | Draws | Win % | Kill % | Avg Rounds | Avg Dmg/Round | Avg Dmg Taken |
| -------- | -----: | ---: | -----: | ----: | ----: | -----: | ---------: | ------------: | ------------: |
| Knight | 60000 | 24805 | 35195 | 0 | 41.3% | 41.3% | 10.90 | 34.55 | 714.0 |
| Paladin | 60000 | 24460 | 35540 | 0 | 40.8% | 40.8% | 11.54 | 36.39 | 570.0 |
| Sorcerer | 60000 | 35262 | 24738 | 0 | 58.8% | 58.8% | 5.44 | 97.57 | 287.6 |
| Druid | 60000 | 35473 | 24527 | 0 | 59.1% | 59.1% | 5.44 | 97.78 | 287.3 |

> _Mirror matchups excluded from per-vocation aggregates (they are 50/50 by definition)._

## Win-Rate Matrix

Row vocation = `A`, value = `A`’s win rate against the column vocation.

| A \ B | Knight | Paladin | Sorcerer | Druid |
| --- | ---: | ---: | ---: | ---: |
| Knight | 49.9% | 40.9% | 41.5% | 41.4% |
| Paladin | 59.9% | 50.1% | 31.5% | 31.6% |
| Sorcerer | 57.2% | 69.0% | 48.5% | 50.2% |
| Druid | 58.7% | 68.5% | 50.8% | 50.6% |

## Detailed Matchup Stats

| A | B | Fights | A Wins | B Wins | Draws | Avg Rounds | A Dmg/Fight | B Dmg/Fight |
| - | - | -----: | -----: | -----: | ----: | ---------: | ----------: | ----------: |
| Knight | Knight | 10000 | 4994 (49.9%) | 5006 (50.1%) | 0 | 20.13 | 676.0 | 677.2 |
| Knight | Paladin | 10000 | 4091 (40.9%) | 5909 (59.1%) | 0 | 19.14 | 526.8 | 718.1 |
| Knight | Sorcerer | 10000 | 4149 (41.5%) | 5851 (58.5%) | 0 | 6.80 | 301.3 | 711.5 |
| Knight | Druid | 10000 | 4143 (41.4%) | 5857 (58.6%) | 0 | 6.78 | 301.1 | 712.4 |
| Paladin | Knight | 10000 | 5989 (59.9%) | 4011 (40.1%) | 0 | 19.22 | 720.1 | 524.7 |
| Paladin | Paladin | 10000 | 5006 (50.1%) | 4994 (49.9%) | 0 | 20.08 | 576.6 | 577.0 |
| Paladin | Sorcerer | 10000 | 3153 (31.5%) | 6847 (68.5%) | 0 | 7.71 | 271.0 | 591.3 |
| Paladin | Druid | 10000 | 3161 (31.6%) | 6839 (68.4%) | 0 | 7.68 | 270.7 | 591.4 |
| Sorcerer | Knight | 10000 | 5718 (57.2%) | 4282 (42.8%) | 0 | 6.71 | 708.6 | 304.8 |
| Sorcerer | Paladin | 10000 | 6898 (69.0%) | 3102 (31.0%) | 0 | 7.76 | 593.2 | 268.9 |
| Sorcerer | Sorcerer | 10000 | 4854 (48.5%) | 5146 (51.5%) | 0 | 1.84 | 286.5 | 294.4 |
| Sorcerer | Druid | 10000 | 5024 (50.2%) | 4976 (49.8%) | 0 | 1.83 | 291.3 | 288.5 |
| Druid | Knight | 10000 | 5871 (58.7%) | 4129 (41.3%) | 0 | 6.77 | 713.5 | 301.2 |
| Druid | Paladin | 10000 | 6854 (68.5%) | 3146 (31.5%) | 0 | 7.73 | 592.4 | 270.8 |
| Druid | Sorcerer | 10000 | 5076 (50.8%) | 4924 (49.2%) | 0 | 1.83 | 291.0 | 288.6 |
| Druid | Druid | 10000 | 5057 (50.6%) | 4943 (49.4%) | 0 | 1.84 | 291.5 | 290.8 |

## Balance Suggestions

### Knight — buff (minor)

**Why:** Win rate 41.3% – mildly below the 50% target.

**Suggested changes:**
- Increase weapon-skill scaling: meleeMaxDamage factor 0.085 → 0.095 for sword/axe/club.

### Paladin — buff (minor)

**Why:** Win rate 40.8% – mildly below the 50% target.

**Suggested changes:**
- Increase Strong Ethereal Spear lvlMul 2.5 → 3.5.

### Sorcerer — nerf (minor)

**Why:** Win rate 58.8% – mildly above the 50% target.

**Suggested changes:**
- Increase Great Fireball mana cost 120 → 160 and cooldown 4 → 6 rounds.

### Druid — nerf (minor)

**Why:** Win rate 59.1% – mildly above the 50% target.

**Suggested changes:**
- Reduce Ultimate Healing (druid) base 110 → 80 and mlMul 12 → 9.

---

_Re-run with:_ `npm run sim:balance`

---

## Level 100

# Combat Balance Report

_Generated: 2026-04-19T12:19:45.857Z • Simulation took 7150 ms_

## Configuration

- **Level:** 100 (both fighters identical level)
- **Fights per matchup:** 10 000
- **Total fights run:** 160 000
- **Vocations:** Knight, Paladin, Sorcerer, Druid
- **Engine:** deterministic Mulberry32 PRNG, base seed `101`
- **Loadout:** standardised mid-game gear per vocation (see `combat-simulator.ts → defaultEquipment`).

## Vocation Summary

| Vocation | Fights | Wins | Losses | Draws | Win % | Kill % | Avg Rounds | Avg Dmg/Round | Avg Dmg Taken |
| -------- | -----: | ---: | -----: | ----: | ----: | -----: | ---------: | ------------: | ------------: |
| Knight | 60000 | 30395 | 29605 | 0 | 50.7% | 50.6% | 11.76 | 58.41 | 1316.5 |
| Paladin | 60000 | 29728 | 30272 | 0 | 49.5% | 49.5% | 16.64 | 49.88 | 1021.3 |
| Sorcerer | 60000 | 29711 | 30289 | 0 | 49.5% | 49.5% | 7.96 | 121.98 | 563.7 |
| Druid | 60000 | 30166 | 29834 | 0 | 50.3% | 50.3% | 7.92 | 123.12 | 561.3 |

> _Mirror matchups excluded from per-vocation aggregates (they are 50/50 by definition)._

## Win-Rate Matrix

Row vocation = `A`, value = `A`’s win rate against the column vocation.

| A \ B | Knight | Paladin | Sorcerer | Druid |
| --- | ---: | ---: | ---: | ---: |
| Knight | 49.7% | 16.4% | 68.1% | 67.2% |
| Paladin | 83.5% | 50.3% | 33.0% | 32.0% |
| Sorcerer | 31.9% | 66.6% | 49.2% | 50.1% |
| Druid | 32.4% | 68.2% | 50.5% | 50.3% |

## Detailed Matchup Stats

| A | B | Fights | A Wins | B Wins | Draws | Avg Rounds | A Dmg/Fight | B Dmg/Fight |
| - | - | -----: | -----: | -----: | ----: | ---------: | ----------: | ----------: |
| Knight | Knight | 10000 | 4966 (49.7%) | 5034 (50.3%) | 0 | 15.87 | 1315.7 | 1318.6 |
| Knight | Paladin | 10000 | 1637 (16.4%) | 8363 (83.6%) | 0 | 21.62 | 815.4 | 1494.5 |
| Knight | Sorcerer | 10000 | 6807 (68.1%) | 3193 (31.9%) | 0 | 6.83 | 623.1 | 1225.6 |
| Knight | Druid | 10000 | 6721 (67.2%) | 3279 (32.8%) | 0 | 6.84 | 619.5 | 1231.8 |
| Paladin | Knight | 10000 | 8345 (83.5%) | 1655 (16.6%) | 0 | 21.61 | 1493.5 | 818.1 |
| Paladin | Paladin | 10000 | 5029 (50.3%) | 4971 (49.7%) | 0 | 31.51 | 1046.3 | 1047.6 |
| Paladin | Sorcerer | 10000 | 3296 (33.0%) | 6704 (67.0%) | 0 | 14.21 | 497.7 | 1121.2 |
| Paladin | Druid | 10000 | 3203 (32.0%) | 6797 (68.0%) | 0 | 14.05 | 495.7 | 1125.4 |
| Sorcerer | Knight | 10000 | 3186 (31.9%) | 6814 (68.1%) | 0 | 6.83 | 1225.2 | 623.9 |
| Sorcerer | Paladin | 10000 | 6663 (66.6%) | 3337 (33.4%) | 0 | 14.26 | 1120.9 | 503.0 |
| Sorcerer | Sorcerer | 10000 | 4922 (49.2%) | 5078 (50.8%) | 0 | 2.81 | 565.8 | 571.5 |
| Sorcerer | Druid | 10000 | 5011 (50.1%) | 4989 (49.9%) | 0 | 2.82 | 568.2 | 566.5 |
| Druid | Knight | 10000 | 3239 (32.4%) | 6761 (67.6%) | 0 | 6.84 | 1228.7 | 621.9 |
| Druid | Paladin | 10000 | 6816 (68.2%) | 3184 (31.8%) | 0 | 14.11 | 1126.9 | 495.9 |
| Druid | Sorcerer | 10000 | 5046 (50.5%) | 4954 (49.5%) | 0 | 2.83 | 568.3 | 566.7 |
| Druid | Druid | 10000 | 5027 (50.3%) | 4973 (49.7%) | 0 | 2.82 | 568.0 | 565.9 |

## Balance Suggestions

No major issues detected — every vocation sits within ±8% of the 50% win-rate target.
---

_Re-run with:_ `npm run sim:balance`