/**
 * Automated combat balance simulator.
 *
 * Builds standardised level-50 combatants for each vocation with a fair-but-realistic
 * gear loadout, then runs thousands of deterministic fights between every matchup
 * (Knight vs Knight, Knight vs Paladin, ...). Aggregates win-rate, average rounds,
 * average damage per round, and kill ratio per vocation.
 *
 * The output is fully deterministic for a given config because Mulberry32 is seeded
 * with a monotonically increasing counter inside `runSimulation`.
 */

import { runBattle, type CombatantInput } from './combat';
import { VOCATIONS, maxHp, maxMana, type Vocation } from './vocations';

export interface SimConfig {
  /** Level used for both fighters in every matchup. */
  level: number;
  /** Number of fights per ordered matchup (Knight vs Sorcerer is separate from Sorcerer vs Knight). */
  fightsPerMatchup: number;
  /** Subset of vocations to include. Defaults to all four. */
  vocations: Vocation[];
  /** Starting RNG seed. Increasing per fight => deterministic but uncorrelated. */
  baseSeed: number;
}

export interface MatchupStat {
  a: Vocation;
  b: Vocation;
  fights: number;
  aWins: number;
  bWins: number;
  draws: number;
  totalRounds: number;
  avgRounds: number;
  aDamageTotal: number;
  bDamageTotal: number;
  aKills: number;
  bKills: number;
}

export interface VocationSummary {
  vocation: Vocation;
  fights: number;
  wins: number;
  losses: number;
  draws: number;
  kills: number;
  /** wins / fights (excluding mirror matchups). */
  winRate: number;
  /** kills / fights — how often this vocation actually finishes the opponent (vs winning by HP timeout). */
  killRate: number;
  /** Mean number of rounds in fights this vocation participated in. */
  avgRounds: number;
  /** Mean damage dealt per round of combat. */
  avgDmgPerRound: number;
  /** Mean total damage taken per fight. */
  avgDmgTaken: number;
}

export interface BalanceSuggestion {
  vocation: Vocation;
  severity: 'minor' | 'moderate' | 'major';
  direction: 'buff' | 'nerf';
  reason: string;
  changes: string[];
}

export interface SimReport {
  config: SimConfig;
  matchups: MatchupStat[];
  summaries: VocationSummary[];
  suggestions: BalanceSuggestion[];
  totalFights: number;
  durationMs: number;
  generatedAt: string;
}

const DEFAULT_VOCATIONS: Vocation[] = ['knight', 'paladin', 'sorcerer', 'druid'];

/**
 * Reasonable skill values that scale with level — anchored on level 50, then
 * extended ~+0.5 per level for combat skills and ~+0.4 for shielding.
 */
function defaultSkills(v: Vocation, level: number): CombatantInput['skills'] {
  const lf = (anchor50: number, perLevel = 0.5) =>
    Math.max(10, Math.round(anchor50 + (level - 50) * perLevel));
  switch (v) {
    case 'knight':
      return {
        fist: 10, axe: 10, club: 10, distance: 10,
        sword: lf(85),
        shielding: lf(80, 0.4),
        magic: lf(9, 0.05),
      };
    case 'paladin':
      return {
        fist: 10, sword: 10, axe: 10, club: 10,
        distance: lf(85),
        shielding: lf(65, 0.4),
        magic: lf(30, 0.2),
      };
    case 'sorcerer':
    case 'druid':
      return {
        fist: 10, sword: 10, axe: 10, club: 10, distance: 10,
        shielding: lf(25, 0.2),
        magic: lf(62, 0.4),
      };
  }
}

/**
 * Gear that grows linearly with level. Anchored on level 50 (rough mid-tier
 * Tibia outfit) and scaled outward.
 */
function defaultEquipment(v: Vocation, level: number): CombatantInput['equipment'] {
  const scale = (anchor50: number, perLevel: number) =>
    Math.max(1, Math.round(anchor50 + (level - 50) * perLevel));
  switch (v) {
    case 'knight':
      return {
        weaponAtk: scale(38, 0.30),
        weaponType: 'sword',
        shieldDef: scale(30, 0.3),
        armor: scale(14, 0.15),
      };
    case 'paladin':
      return {
        weaponAtk: scale(30, 0.30),
        weaponType: 'distance',
        shieldDef: scale(24, 0.25),
        armor: scale(11, 0.12),
      };
    case 'sorcerer':
      return {
        weaponAtk: 0,
        weaponType: 'wand',
        shieldDef: scale(5, 0.06),
        armor: scale(6, 0.08),
        wandMin: scale(18, 0.18),
        wandMax: scale(33, 0.25),
      };
    case 'druid':
      return {
        weaponAtk: 0,
        weaponType: 'rod',
        shieldDef: scale(5, 0.06),
        armor: scale(6, 0.08),
        wandMin: scale(18, 0.18),
        wandMax: scale(33, 0.25),
      };
  }
}

function defaultPotions(v: Vocation, level: number): { healthPotions: number; manaPotions: number } {
  const bonus = Math.floor((level - 50) / 25); // every 25 levels = +1 of each
  if (v === 'knight') return { healthPotions: 8 + bonus, manaPotions: 1 + bonus };
  if (v === 'paladin') return { healthPotions: 6 + bonus, manaPotions: 4 + bonus };
  return { healthPotions: 4 + bonus, manaPotions: 8 + bonus };
}

function buildSimCombatant(v: Vocation, level: number, idSuffix: string): CombatantInput {
  const pot = defaultPotions(v, level);
  return {
    id: `${v}-${idSuffix}`,
    name: `${VOCATIONS[v].name}-${idSuffix}`,
    vocation: v,
    level,
    hp: maxHp(v, level),
    mana: maxMana(v, level),
    skills: defaultSkills(v, level),
    equipment: defaultEquipment(v, level),
    healthPotions: pot.healthPotions,
    manaPotions: pot.manaPotions,
  };
}

export function runSimulation(partial: Partial<SimConfig> = {}): SimReport {
  const cfg: SimConfig = {
    level: partial.level ?? 50,
    fightsPerMatchup: partial.fightsPerMatchup ?? 5000,
    vocations: partial.vocations ?? DEFAULT_VOCATIONS,
    baseSeed: partial.baseSeed ?? 1,
  };

  const matchups: MatchupStat[] = [];
  const t0 = Date.now();
  let seed = cfg.baseSeed;

  for (const a of cfg.vocations) {
    for (const b of cfg.vocations) {
      const stat: MatchupStat = {
        a,
        b,
        fights: cfg.fightsPerMatchup,
        aWins: 0,
        bWins: 0,
        draws: 0,
        totalRounds: 0,
        avgRounds: 0,
        aDamageTotal: 0,
        bDamageTotal: 0,
        aKills: 0,
        bKills: 0,
      };

      for (let i = 0; i < cfg.fightsPerMatchup; i++) {
        const A = buildSimCombatant(a, cfg.level, 'A');
        const B = buildSimCombatant(b, cfg.level, 'B');
        const startHpA = A.hp;
        const startHpB = B.hp;
        const r = runBattle(A, B, seed++);

        stat.totalRounds += r.totalRounds;
        if (r.winnerId === A.id) {
          stat.aWins++;
          if ((r.finalHp[B.id] ?? 0) <= 0) stat.aKills++;
        } else if (r.winnerId === B.id) {
          stat.bWins++;
          if ((r.finalHp[A.id] ?? 0) <= 0) stat.bKills++;
        } else {
          stat.draws++;
        }
        stat.aDamageTotal += Math.max(0, startHpB - (r.finalHp[B.id] ?? 0));
        stat.bDamageTotal += Math.max(0, startHpA - (r.finalHp[A.id] ?? 0));
      }
      stat.avgRounds = stat.totalRounds / stat.fights;
      matchups.push(stat);
    }
  }

  const summaries = aggregateSummaries(cfg.vocations, matchups);
  const suggestions = buildSuggestions(summaries, matchups);

  return {
    config: cfg,
    matchups,
    summaries,
    suggestions,
    totalFights: matchups.reduce((s, m) => s + m.fights, 0),
    durationMs: Date.now() - t0,
    generatedAt: new Date().toISOString(),
  };
}

function aggregateSummaries(vocations: Vocation[], matchups: MatchupStat[]): VocationSummary[] {
  return vocations.map((v) => {
    let fights = 0;
    let wins = 0;
    let losses = 0;
    let draws = 0;
    let kills = 0;
    let roundsParticipated = 0;
    let dmgDealt = 0;
    let dmgTaken = 0;

    for (const m of matchups) {
      if (m.a === m.b) continue; // skip mirror to avoid double-counting & 50/50 noise
      if (m.a === v) {
        fights += m.fights;
        wins += m.aWins;
        losses += m.bWins;
        draws += m.draws;
        kills += m.aKills;
        roundsParticipated += m.totalRounds;
        dmgDealt += m.aDamageTotal;
        dmgTaken += m.bDamageTotal;
      } else if (m.b === v) {
        fights += m.fights;
        wins += m.bWins;
        losses += m.aWins;
        draws += m.draws;
        kills += m.bKills;
        roundsParticipated += m.totalRounds;
        dmgDealt += m.bDamageTotal;
        dmgTaken += m.aDamageTotal;
      }
    }
    return {
      vocation: v,
      fights,
      wins,
      losses,
      draws,
      kills,
      winRate: fights > 0 ? wins / fights : 0,
      killRate: fights > 0 ? kills / fights : 0,
      avgRounds: fights > 0 ? roundsParticipated / fights : 0,
      avgDmgPerRound: roundsParticipated > 0 ? dmgDealt / roundsParticipated : 0,
      avgDmgTaken: fights > 0 ? dmgTaken / fights : 0,
    };
  });
}

function buildSuggestions(summaries: VocationSummary[], matchups: MatchupStat[]): BalanceSuggestion[] {
  const out: BalanceSuggestion[] = [];

  for (const s of summaries) {
    const wr = s.winRate;
    if (wr >= 0.65) {
      out.push({
        vocation: s.vocation,
        severity: wr >= 0.75 ? 'major' : 'moderate',
        direction: 'nerf',
        reason: `Win rate ${(wr * 100).toFixed(1)}% across all matchups – clearly overtuned.`,
        changes: nerfChanges(s.vocation),
      });
    } else if (wr <= 0.35) {
      out.push({
        vocation: s.vocation,
        severity: wr <= 0.25 ? 'major' : 'moderate',
        direction: 'buff',
        reason: `Win rate ${(wr * 100).toFixed(1)}% across all matchups – consistently underperforms.`,
        changes: buffChanges(s.vocation),
      });
    } else if (wr >= 0.58) {
      out.push({
        vocation: s.vocation,
        severity: 'minor',
        direction: 'nerf',
        reason: `Win rate ${(wr * 100).toFixed(1)}% – mildly above the 50% target.`,
        changes: nerfChanges(s.vocation).slice(0, 1),
      });
    } else if (wr <= 0.42) {
      out.push({
        vocation: s.vocation,
        severity: 'minor',
        direction: 'buff',
        reason: `Win rate ${(wr * 100).toFixed(1)}% – mildly below the 50% target.`,
        changes: buffChanges(s.vocation).slice(0, 1),
      });
    }
  }

  // Specific cross-matchup pathologies
  for (const m of matchups) {
    if (m.a === m.b) continue;
    const aRate = m.aWins / m.fights;
    if (aRate >= 0.85) {
      out.push({
        vocation: m.a,
        severity: 'major',
        direction: 'nerf',
        reason: `Wins ${(aRate * 100).toFixed(1)}% vs ${VOCATIONS[m.b].name} (${m.fights} fights) — counter is too hard.`,
        changes: [`Tune the ${VOCATIONS[m.a].name}↔${VOCATIONS[m.b].name} matchup specifically (resistances, spell cooldowns).`],
      });
    }
  }

  return out;
}

function nerfChanges(v: Vocation): string[] {
  switch (v) {
    case 'knight':
      return [
        'Reduce hpPerLevel from 15 → 13.',
        'Lower Berserk damage formula (base 30 → 22, lvlMul 4 → 3).',
        'Increase Charge cooldown 8 → 12 rounds and reduce buff duration 4 → 3 rounds.',
        'Cap shield-block reduction (defenseFactor balanced 1.5 → 1.35).',
      ];
    case 'paladin':
      return [
        'Reduce Divine Healing base 80 → 60 and mlMul 8 → 6.',
        'Increase Strong Ethereal Spear mana cost 55 → 75 with 2-round cooldown.',
        'Reduce hpPerLevel 10 → 9 OR mpPerLevel 15 → 12.',
        'Salvation cooldown 4 → 6 rounds.',
      ];
    case 'sorcerer':
      return [
        'Increase Great Fireball mana cost 120 → 160 and cooldown 4 → 6 rounds.',
        'Reduce Energy Strike base 25 → 18, mlMul 5 → 4.',
        'Halve passive mana regen for sorcerer (or remove it for casters at low MP).',
        'Increase magic skill factor 1.1 → 1.2 (slightly slower scaling).',
      ];
    case 'druid':
      return [
        'Reduce Ultimate Healing (druid) base 110 → 80 and mlMul 12 → 9.',
        'Reduce Wrath of Nature base 60 → 50, lvlMul 3 → 2.',
        'Add 2-round cooldown on Ultimate Healing in addition to current 3.',
        'Lower mpPerLevel 30 → 26.',
      ];
  }
}

function buffChanges(v: Vocation): string[] {
  switch (v) {
    case 'knight':
      return [
        'Increase weapon-skill scaling: meleeMaxDamage factor 0.085 → 0.095 for sword/axe/club.',
        'Add a self-heal spell ("exura") base 45 + ML*2 every 5 rounds.',
        'Berserk lvlMul 4 → 5 and variance 30 → 40.',
        'Reduce Charge mana cost 100 → 70.',
      ];
    case 'paladin':
      return [
        'Increase Strong Ethereal Spear lvlMul 2.5 → 3.5.',
        'Add Divine Caldera (AoE) base 40 + ML*5, mana 120, cd 3.',
        'Increase distance weapon attack scaling vs armor (treat distance armor as 75% effective).',
        'Increase hpPerLevel 10 → 11.',
      ];
    case 'sorcerer':
      return [
        'Reduce Great Fireball mana cost 120 → 90.',
        'Increase Fire Wave base 20 → 28.',
        'Lower Ultimate Healing cooldown 4 → 3.',
        'Treat magic damage as ignoring 25% more armor (already half — make it third).',
      ];
    case 'druid':
      return [
        'Increase Wrath of Nature mlMul 8 → 10.',
        'Reduce Ultimate Healing mana 160 → 120.',
        'Add Ice Wave AoE base 30 + ML*4, mana 50, cd 2.',
        'Increase mpPerLevel 30 → 32.',
      ];
  }
}

/* ---------------------------- Formatting helpers ---------------------------- */

function pad(value: string | number, width: number, align: 'left' | 'right' = 'left'): string {
  const s = String(value);
  if (s.length >= width) return s;
  return align === 'left' ? s.padEnd(width) : s.padStart(width);
}

function asciiTable(headers: string[], rows: (string | number)[][], aligns: ('left' | 'right')[] = []): string {
  const stringRows = rows.map((r) => r.map((c) => (typeof c === 'number' ? c.toString() : c)));
  const widths = headers.map((h, i) =>
    Math.max(h.length, ...stringRows.map((r) => (r[i] ?? '').length)),
  );
  const sep = '+' + widths.map((w) => '-'.repeat(w + 2)).join('+') + '+';
  const fmtRow = (cells: string[]) =>
    '| ' +
    cells
      .map((c, i) => pad(c, widths[i], aligns[i] ?? (i === 0 ? 'left' : 'right')))
      .join(' | ') +
    ' |';
  return [sep, fmtRow(headers), sep, ...stringRows.map(fmtRow), sep].join('\n');
}

function pct(n: number): string {
  return `${(n * 100).toFixed(1)}%`;
}

function num(n: number, decimals = 2): string {
  return n.toFixed(decimals);
}

export function formatSummaryTable(summaries: VocationSummary[]): string {
  const headers = ['Vocation', 'Fights', 'Wins', 'Losses', 'Draws', 'Win %', 'Kill %', 'Avg Rounds', 'Avg Dmg/Round', 'Avg Dmg Taken'];
  const rows = summaries.map((s) => [
    VOCATIONS[s.vocation].name,
    s.fights,
    s.wins,
    s.losses,
    s.draws,
    pct(s.winRate),
    pct(s.killRate),
    num(s.avgRounds, 2),
    num(s.avgDmgPerRound, 2),
    num(s.avgDmgTaken, 1),
  ]);
  return asciiTable(headers, rows);
}

export function formatMatchupMatrix(vocations: Vocation[], matchups: MatchupStat[]): string {
  const headers = ['A \\ B', ...vocations.map((v) => VOCATIONS[v].name)];
  const rows = vocations.map((a) => {
    const row: (string | number)[] = [VOCATIONS[a].name];
    for (const b of vocations) {
      const m = matchups.find((mm) => mm.a === a && mm.b === b)!;
      row.push(`${pct(m.aWins / m.fights)}`);
    }
    return row;
  });
  return asciiTable(headers, rows);
}

export function formatMatchupDetails(matchups: MatchupStat[]): string {
  const headers = ['A', 'B', 'Fights', 'A Wins', 'B Wins', 'Draws', 'Avg Rounds', 'A Dmg/F', 'B Dmg/F'];
  const rows = matchups.map((m) => [
    VOCATIONS[m.a].name,
    VOCATIONS[m.b].name,
    m.fights,
    `${m.aWins} (${pct(m.aWins / m.fights)})`,
    `${m.bWins} (${pct(m.bWins / m.fights)})`,
    m.draws,
    num(m.avgRounds, 2),
    num(m.aDamageTotal / m.fights, 1),
    num(m.bDamageTotal / m.fights, 1),
  ]);
  return asciiTable(headers, rows);
}

export function renderConsoleReport(report: SimReport): string {
  const lines: string[] = [];
  lines.push('==============================================================');
  lines.push('  TIBIA-FIGHT • Combat Balance Simulation');
  lines.push('==============================================================');
  lines.push(
    `  Level:           ${report.config.level}    ` +
      `Fights/matchup:  ${report.config.fightsPerMatchup}    ` +
      `Total fights:    ${report.totalFights}`,
  );
  lines.push(`  Generated:       ${report.generatedAt}    Took:  ${report.durationMs} ms`);
  lines.push('');
  lines.push('--- Vocation Summary (mirror matchups excluded) ---');
  lines.push(formatSummaryTable(report.summaries));
  lines.push('');
  lines.push('--- Win-rate matrix (row = A, value = A wins vs B) ---');
  lines.push(formatMatchupMatrix(report.config.vocations, report.matchups));
  lines.push('');
  lines.push('--- Detailed matchup stats ---');
  lines.push(formatMatchupDetails(report.matchups));
  lines.push('');
  lines.push('--- Balance Suggestions ---');
  if (report.suggestions.length === 0) {
    lines.push('  (No major issues detected — all vocations within ±8% of 50% win rate.)');
  } else {
    for (const s of report.suggestions) {
      lines.push(
        `  [${s.severity.toUpperCase()} ${s.direction.toUpperCase()}] ${VOCATIONS[s.vocation].name}: ${s.reason}`,
      );
      for (const c of s.changes) lines.push(`     • ${c}`);
    }
  }
  lines.push('==============================================================');
  return lines.join('\n');
}

export function renderMarkdownReport(report: SimReport): string {
  const lines: string[] = [];
  lines.push('# Combat Balance Report');
  lines.push('');
  lines.push(`_Generated: ${report.generatedAt} • Simulation took ${report.durationMs} ms_`);
  lines.push('');
  lines.push('## Configuration');
  lines.push('');
  lines.push(`- **Level:** ${report.config.level} (both fighters identical level)`);
  lines.push(`- **Fights per matchup:** ${report.config.fightsPerMatchup.toLocaleString()}`);
  lines.push(`- **Total fights run:** ${report.totalFights.toLocaleString()}`);
  lines.push(`- **Vocations:** ${report.config.vocations.map((v) => VOCATIONS[v].name).join(', ')}`);
  lines.push(`- **Engine:** deterministic Mulberry32 PRNG, base seed \`${report.config.baseSeed}\``);
  lines.push(
    '- **Loadout:** standardised mid-game gear per vocation (see `combat-simulator.ts → defaultEquipment`).',
  );
  lines.push('');

  lines.push('## Vocation Summary');
  lines.push('');
  lines.push(
    '| Vocation | Fights | Wins | Losses | Draws | Win % | Kill % | Avg Rounds | Avg Dmg/Round | Avg Dmg Taken |',
  );
  lines.push(
    '| -------- | -----: | ---: | -----: | ----: | ----: | -----: | ---------: | ------------: | ------------: |',
  );
  for (const s of report.summaries) {
    lines.push(
      `| ${VOCATIONS[s.vocation].name} | ${s.fights} | ${s.wins} | ${s.losses} | ${s.draws} | ${pct(s.winRate)} | ${pct(
        s.killRate,
      )} | ${num(s.avgRounds, 2)} | ${num(s.avgDmgPerRound, 2)} | ${num(s.avgDmgTaken, 1)} |`,
    );
  }
  lines.push('');
  lines.push('> _Mirror matchups excluded from per-vocation aggregates (they are 50/50 by definition)._');
  lines.push('');

  lines.push('## Win-Rate Matrix');
  lines.push('');
  lines.push('Row vocation = `A`, value = `A`’s win rate against the column vocation.');
  lines.push('');
  const vocations = report.config.vocations;
  lines.push('| A \\ B | ' + vocations.map((v) => VOCATIONS[v].name).join(' | ') + ' |');
  lines.push('| --- | ' + vocations.map(() => '---:').join(' | ') + ' |');
  for (const a of vocations) {
    const cells = vocations.map((b) => {
      const m = report.matchups.find((mm) => mm.a === a && mm.b === b)!;
      return pct(m.aWins / m.fights);
    });
    lines.push(`| ${VOCATIONS[a].name} | ${cells.join(' | ')} |`);
  }
  lines.push('');

  lines.push('## Detailed Matchup Stats');
  lines.push('');
  lines.push('| A | B | Fights | A Wins | B Wins | Draws | Avg Rounds | A Dmg/Fight | B Dmg/Fight |');
  lines.push('| - | - | -----: | -----: | -----: | ----: | ---------: | ----------: | ----------: |');
  for (const m of report.matchups) {
    lines.push(
      `| ${VOCATIONS[m.a].name} | ${VOCATIONS[m.b].name} | ${m.fights} | ${m.aWins} (${pct(
        m.aWins / m.fights,
      )}) | ${m.bWins} (${pct(m.bWins / m.fights)}) | ${m.draws} | ${num(m.avgRounds, 2)} | ${num(
        m.aDamageTotal / m.fights,
        1,
      )} | ${num(m.bDamageTotal / m.fights, 1)} |`,
    );
  }
  lines.push('');

  lines.push('## Balance Suggestions');
  lines.push('');
  if (report.suggestions.length === 0) {
    lines.push('No major issues detected — every vocation sits within ±8% of the 50% win-rate target.');
  } else {
    for (const s of report.suggestions) {
      lines.push(
        `### ${VOCATIONS[s.vocation].name} — ${s.direction} (${s.severity})`,
      );
      lines.push('');
      lines.push(`**Why:** ${s.reason}`);
      lines.push('');
      lines.push('**Suggested changes:**');
      for (const c of s.changes) lines.push(`- ${c}`);
      lines.push('');
    }
  }

  lines.push('---');
  lines.push('');
  lines.push('_Re-run with:_ `npm run sim:balance`');
  return lines.join('\n');
}
