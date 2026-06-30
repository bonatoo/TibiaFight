/**
 * CLI runner for the Tibia-Fight combat balance simulator.
 *
 * Usage:
 *   npm run sim:balance
 *   npm run sim:balance -- --fights=10000 --levels=50,100
 */

import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  renderConsoleReport,
  renderMarkdownReport,
  runSimulation,
  type SimReport,
} from '../src/lib/tibia/combat-simulator';

interface CliConfig {
  fightsPerMatchup: number;
  levels: number[];
  baseSeed: number;
}

function parseArgs(argv: string[]): CliConfig {
  const cfg: CliConfig = { fightsPerMatchup: 10000, levels: [50, 100], baseSeed: 1 };
  for (const arg of argv.slice(2)) {
    const m = /^--([\w-]+)=(.+)$/.exec(arg);
    if (!m) continue;
    const [, key, raw] = m;
    if (key === 'fights') cfg.fightsPerMatchup = Number(raw);
    else if (key === 'level') cfg.levels = [Number(raw)];
    else if (key === 'levels') cfg.levels = raw.split(',').map((s) => Number(s.trim())).filter((n) => Number.isFinite(n));
    else if (key === 'seed') cfg.baseSeed = Number(raw);
  }
  return cfg;
}

function main(): void {
  const cli = parseArgs(process.argv);
  const reports: SimReport[] = [];

  for (const level of cli.levels) {
    process.stdout.write(`\n>>> Running ${cli.fightsPerMatchup} fights/matchup at level ${level}...\n`);
    const r = runSimulation({
      fightsPerMatchup: cli.fightsPerMatchup,
      level,
      baseSeed: cli.baseSeed + level,
    });
    process.stdout.write(renderConsoleReport(r) + '\n');
    reports.push(r);
  }

  const md = reports.map((r) => `## Level ${r.config.level}\n\n` + renderMarkdownReport(r)).join('\n\n---\n\n');
  const header =
    `# Combat Balance Report — multi-level\n\n` +
    `_Generated: ${new Date().toISOString()} • Levels: ${cli.levels.join(', ')} • ` +
    `${cli.fightsPerMatchup.toLocaleString()} fights per matchup_\n\n`;

  const outPath = resolve(process.cwd(), 'combat-balance-report.md');
  writeFileSync(outPath, header + md, 'utf8');
  process.stdout.write(`\nMarkdown report written to: ${outPath}\n`);
}

main();
