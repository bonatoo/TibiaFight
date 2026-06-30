import type { ItemRow } from './character-service';

export type RarityTier =
  | 'common'
  | 'rare'
  | 'epic'
  | 'legendary'
  | 'mythical'
  | 'world_ending';

export type RarityAttributeKey =
  | 'max_hp'
  | 'max_mana'
  | 'magic_level'
  | 'critical_chance'
  | 'skill_sword'
  | 'skill_axe'
  | 'skill_club'
  | 'skill_distance'
  | 'skill_shielding';

export interface RarityAttribute {
  key: RarityAttributeKey;
  label: string;
  value: number;
  format: 'flat' | 'percent';
}

export interface ItemRarityData {
  tier: RarityTier;
  displayName: string;
  statBonusPct: number;
  minBonus: number;
  statBonuses: Partial<Record<'atk' | 'def' | 'arm', number>>;
  attributes: RarityAttribute[];
}

export interface RarityConfig {
  label: string;
  chance: number;
  maxAttributes: number;
  statBonusPct: number;
  minBonus: number;
}

export const RARITY_CONFIG: Record<RarityTier, RarityConfig> = {
  common: {
    label: 'Common',
    chance: 0.86,
    maxAttributes: 1,
    statBonusPct: 0.05,
    minBonus: 1,
  },
  rare: {
    label: 'Rare',
    chance: 0.084,
    maxAttributes: 2,
    statBonusPct: 0.08,
    minBonus: 1,
  },
  epic: {
    label: 'Epic',
    chance: 0.033,
    maxAttributes: 3,
    statBonusPct: 0.11,
    minBonus: 2,
  },
  legendary: {
    label: 'Legendary',
    chance: 0.0165,
    maxAttributes: 4,
    statBonusPct: 0.15,
    minBonus: 3,
  },
  mythical: {
    label: 'Mythical',
    chance: 0.005,
    maxAttributes: 5,
    statBonusPct: 0.2,
    minBonus: 4,
  },
  world_ending: {
    label: 'World Ending',
    chance: 0,
    maxAttributes: 5,
    statBonusPct: 0.45,
    minBonus: 6,
  },
};

export const RARITY_TIERS: RarityTier[] = [
  'common',
  'rare',
  'epic',
  'legendary',
  'mythical',
  'world_ending',
];

const EQUIPMENT_SLOTS = new Set(['weapon', 'shield', 'head', 'helmet', 'armor', 'legs', 'boots', 'amulet', 'ring', 'ammo']);

const TWO_HANDED_WEAPON_IDS = new Set([
  'scythe',
  'battle_axe',
  'ripper_lance',
  'obsidian_lance',
  'halberd',
  'double_axe',
]);

const ATTRIBUTE_LABELS: Record<RarityAttributeKey, string> = {
  max_hp: 'Max HP',
  max_mana: 'Max Mana',
  magic_level: 'Magic Level',
  critical_chance: 'Critical Chance',
  skill_sword: 'Sword Fighting',
  skill_axe: 'Axe Fighting',
  skill_club: 'Club Fighting',
  skill_distance: 'Distance Fighting',
  skill_shielding: 'Shielding',
};

export function isRarityEligibleItem(item: Pick<ItemRow, 'slot' | 'type'>): boolean {
  return EQUIPMENT_SLOTS.has(item.slot) || item.type === 'weapon';
}

/** Per-item affix tier roll. `hunt` is much closer to classic 7.4 loot feel than boss/global rates. */
export type ItemRollLootContext = 'default' | 'hunt';

const HUNT_ROLL_RARITY_CHANCES: Record<'mythical' | 'legendary' | 'epic' | 'rare', number> = {
  mythical: 0.001,
  legendary: 0.0015,
  epic: 0.006,
  rare: 0.022,
};

export function rollRarity(
  rng: () => number,
  options: {
    allowWorldEnding?: boolean;
    worldEndingChance?: number;
    lootContext?: ItemRollLootContext;
  } = {},
): RarityTier {
  if (options.allowWorldEnding && rng() < (options.worldEndingChance ?? 0.0005)) {
    return 'world_ending';
  }

  const roll = rng();
  if (options.lootContext === 'hunt') {
    let cumulative = 0;
    for (const tier of ['mythical', 'legendary', 'epic', 'rare'] as const) {
      cumulative += HUNT_ROLL_RARITY_CHANCES[tier];
      if (roll < cumulative) return tier;
    }
    return 'common';
  }

  let cumulative = 0;
  for (const tier of ['mythical', 'legendary', 'epic', 'rare'] as const) {
    cumulative += RARITY_CONFIG[tier].chance;
    if (roll < cumulative) return tier;
  }
  return 'common';
}

export function rollItemRarity(
  item: Pick<ItemRow, 'id' | 'name' | 'slot' | 'type' | 'atk' | 'def' | 'arm' | 'description'>,
  rng: () => number,
  options: {
    allowWorldEnding?: boolean;
    worldEndingChance?: number;
    lootContext?: ItemRollLootContext;
  } = {},
): ItemRarityData | null {
  if (!isRarityEligibleItem(item)) return null;
  const tier = rollRarity(rng, options);
  return buildRarityData(item, tier, rng);
}

export function buildRarityData(
  item: Pick<ItemRow, 'id' | 'name' | 'slot' | 'type' | 'atk' | 'def' | 'arm' | 'description'>,
  tier: RarityTier,
  rng: () => number = Math.random,
): ItemRarityData {
  const config = RARITY_CONFIG[tier];
  const statBonuses = rollStatBonuses(item, config);
  const attributeSlots = config.maxAttributes + (isTwoHandedWeapon(item) ? 1 : 0);
  const attributes = rollAttributes(item, tier, attributeSlots, rng);
  return {
    tier,
    displayName: `${config.label} ${item.name}`,
    statBonusPct: config.statBonusPct,
    minBonus: config.minBonus,
    statBonuses,
    attributes,
  };
}

export function getEffectiveItem<T extends { name: string; atk?: number | null; def?: number | null; arm?: number | null }>(
  item: T,
  rarity: ItemRarityData | null | undefined,
): T {
  if (!rarity) return item;
  return {
    ...item,
    name: rarity.displayName,
    atk: (item.atk ?? 0) + (rarity.statBonuses.atk ?? 0),
    def: (item.def ?? 0) + (rarity.statBonuses.def ?? 0),
    arm: (item.arm ?? 0) + (rarity.statBonuses.arm ?? 0),
  };
}

export function getDisplayName(item: Pick<ItemRow, 'name'>, rarity: ItemRarityData | null | undefined): string {
  return rarity?.displayName ?? item.name;
}

export function getRarityLabel(rarity: ItemRarityData | RarityTier | null | undefined): string | null {
  if (!rarity) return null;
  const tier = typeof rarity === 'string' ? rarity : rarity.tier;
  return RARITY_CONFIG[tier]?.label ?? null;
}

export function parseRarity(value: unknown): ItemRarityData | null {
  if (!value || typeof value !== 'object') return null;
  const raw = value as Partial<ItemRarityData>;
  if (!raw.tier || !RARITY_TIERS.includes(raw.tier)) return null;
  const config = RARITY_CONFIG[raw.tier];
  return {
    tier: raw.tier,
    displayName: typeof raw.displayName === 'string' ? raw.displayName : config.label,
    statBonusPct: typeof raw.statBonusPct === 'number' ? raw.statBonusPct : config.statBonusPct,
    minBonus: typeof raw.minBonus === 'number' ? raw.minBonus : config.minBonus,
    statBonuses: isRecord(raw.statBonuses) ? sanitizeStatBonuses(raw.statBonuses) : {},
    attributes: Array.isArray(raw.attributes) ? raw.attributes.filter(isRarityAttribute) : [],
  };
}

export function rarityAttributeValue(attribute: RarityAttribute): string {
  const prefix = attribute.value > 0 ? '+' : '';
  return attribute.format === 'percent'
    ? `${prefix}${attribute.value}%`
    : `${prefix}${attribute.value}`;
}

function rollStatBonuses(
  item: Pick<ItemRow, 'atk' | 'def' | 'arm'>,
  config: RarityConfig,
): Partial<Record<'atk' | 'def' | 'arm', number>> {
  const out: Partial<Record<'atk' | 'def' | 'arm', number>> = {};
  for (const stat of ['atk', 'def', 'arm'] as const) {
    const base = item[stat];
    if (base > 0) out[stat] = Math.max(config.minBonus, Math.ceil(base * config.statBonusPct));
  }
  return out;
}

function rollAttributes(
  item: Pick<ItemRow, 'slot' | 'type'>,
  tier: RarityTier,
  maxAttributes: number,
  rng: () => number,
): RarityAttribute[] {
  const pool = attributePoolForItem(item);
  const count = Math.min(maxAttributes, pool.length);
  const available = [...pool];
  const attributes: RarityAttribute[] = [];
  for (let i = 0; i < count; i++) {
    const index = Math.floor(rng() * available.length);
    const key = available.splice(index, 1)[0];
    attributes.push(buildAttribute(key, tier, rng));
  }
  return attributes;
}

function attributePoolForItem(item: Pick<ItemRow, 'slot' | 'type'>): RarityAttributeKey[] {
  if (item.slot === 'weapon') {
    if (item.type === 'wand' || item.type === 'rod') {
      return ['magic_level', 'max_mana', 'critical_chance', 'max_hp'];
    }
    if (item.type === 'distance') {
      return ['skill_distance', 'critical_chance', 'max_hp', 'max_mana'];
    }
    if (item.type === 'axe') return ['skill_axe', 'critical_chance', 'max_hp', 'skill_shielding'];
    if (item.type === 'club') return ['skill_club', 'critical_chance', 'max_hp', 'skill_shielding'];
    return ['skill_sword', 'critical_chance', 'max_hp', 'skill_shielding'];
  }
  if (item.slot === 'shield') return ['skill_shielding', 'max_hp', 'max_mana'];
  if (item.slot === 'ring' || item.slot === 'amulet') return ['max_hp', 'max_mana', 'magic_level', 'critical_chance'];
  return ['max_hp', 'max_mana', 'magic_level', 'skill_shielding'];
}

function buildAttribute(key: RarityAttributeKey, tier: RarityTier, rng: () => number): RarityAttribute {
  const min = RARITY_CONFIG[tier].minBonus;
  const spread = Math.max(1, min);
  const roll = min + Math.floor(rng() * (spread + 1));
  switch (key) {
    case 'max_hp':
      return { key, label: ATTRIBUTE_LABELS[key], value: roll * 10, format: 'flat' };
    case 'max_mana':
      return { key, label: ATTRIBUTE_LABELS[key], value: roll * 8, format: 'flat' };
    case 'critical_chance':
      return { key, label: ATTRIBUTE_LABELS[key], value: Math.min(18, roll), format: 'percent' };
    case 'magic_level':
      return { key, label: ATTRIBUTE_LABELS[key], value: Math.max(1, Math.ceil(roll / 2)), format: 'flat' };
    default:
      return { key, label: ATTRIBUTE_LABELS[key], value: roll, format: 'flat' };
  }
}

function isTwoHandedWeapon(item: Pick<ItemRow, 'id' | 'slot' | 'description'>): boolean {
  if (item.slot !== 'weapon') return false;
  return TWO_HANDED_WEAPON_IDS.has(item.id) || /\btwo-handed\b/i.test(item.description ?? '');
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function sanitizeStatBonuses(value: Record<string, unknown>): Partial<Record<'atk' | 'def' | 'arm', number>> {
  const out: Partial<Record<'atk' | 'def' | 'arm', number>> = {};
  for (const key of ['atk', 'def', 'arm'] as const) {
    if (typeof value[key] === 'number') out[key] = value[key];
  }
  return out;
}

function isRarityAttribute(value: unknown): value is RarityAttribute {
  if (!isRecord(value)) return false;
  return (
    typeof value.key === 'string' &&
    (value.key as RarityAttributeKey) in ATTRIBUTE_LABELS &&
    typeof value.label === 'string' &&
    typeof value.value === 'number' &&
    (value.format === 'flat' || value.format === 'percent')
  );
}
