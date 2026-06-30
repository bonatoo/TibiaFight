/** Premium auto-loot (plan P08): filters simulated loot before persistence. Premium only. */

export type AutoLootMode = 'all' | 'whitelist' | 'blacklist';

export interface AutoLootFilterConfig {
  mode: AutoLootMode;
  /** Item ids for whitelist/blacklist modes */
  itemIds?: string[];
}

export function parseAutoLootFilter(raw: unknown): AutoLootFilterConfig | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  const mode = o.mode;
  if (mode !== 'all' && mode !== 'whitelist' && mode !== 'blacklist') return null;
  const itemIds = Array.isArray(o.itemIds)
    ? o.itemIds.filter((x): x is string => typeof x === 'string' && x.length > 0 && x.length < 120)
    : undefined;
  return { mode, itemIds };
}

/** Drops loot entries not matching rules (whitelist/blacklist). */
export function applyAutoLootFilter(
  loot: Record<string, number>,
  cfg: AutoLootFilterConfig | null,
): Record<string, number> {
  if (!cfg || cfg.mode === 'all') return { ...loot };
  const ids = new Set(cfg.itemIds ?? []);
  const out: Record<string, number> = {};
  for (const [itemId, qty] of Object.entries(loot)) {
    if (qty <= 0) continue;
    const inSet = ids.has(itemId);
    if (cfg.mode === 'whitelist') {
      if (inSet) out[itemId] = qty;
    } else if (cfg.mode === 'blacklist') {
      if (!inSet) out[itemId] = qty;
    }
  }
  return out;
}
