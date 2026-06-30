import type { HuntingPlaceRow } from './hunting-service';

export type HuntingCityId = 'carlin' | 'thais' | 'venore' | 'abd' | 'edron' | 'darashia' | 'other';

export const HUNTING_CITY_ORDER: HuntingCityId[] = [
  'carlin',
  'thais',
  'venore',
  'abd',
  'edron',
  'darashia',
  'other',
];

/** Main five cities in tab order (left-to-right). `other` is appended in the UI when it has places. */
export const HUNTING_MAIN_TAB_ORDER: HuntingCityId[] = [
  'carlin',
  'thais',
  'venore',
  'abd',
  'edron',
  'darashia',
];

/** Short labels for horizontal tab strip (not all-caps). */
export const HUNTING_TAB_LABELS: Record<HuntingCityId, string> = {
  carlin: 'Carlin',
  thais: 'Thais',
  venore: 'Venore',
  abd: "Ab'Dendriel",
  edron: 'Edron',
  darashia: 'Darashia',
  other: 'Other realms',
};

export const HUNTING_CITY_HEADINGS: Record<HuntingCityId, string> = {
  carlin: 'CARLIN',
  thais: 'THAIS',
  venore: 'VENORE',
  abd: "AB'DENDRIEL",
  edron: 'EDRON',
  darashia: 'DARASHIA',
  other: 'OTHER REALMS',
};

export function getHuntingCityId(place: HuntingPlaceRow): HuntingCityId {
  if (place.id === 'venore_dragon_cave' || place.id === 'orc_fortress') return 'venore';
  if (place.id.startsWith('edron_')) return 'edron';
  if (place.id.startsWith('darashia_')) return 'darashia';

  const m = place.name.match(/\(([^)]+)\)\s*$/);
  if (m) {
    const t = m[1].toLowerCase();
    if (t.includes('carlin')) return 'carlin';
    if (t.includes('thais') || t.includes('sternum')) return 'thais';
    if (t.includes('venore')) return 'venore';
    if (t.includes('dendriel')) return 'abd';
    if (t.includes('edron')) return 'edron';
    if (t.includes('darashia')) return 'darashia';
  }
  if (place.name.toLowerCase().includes('darashia')) return 'darashia';
  return 'other';
}

export function groupHuntingPlacesByCity(
  places: HuntingPlaceRow[],
): Map<HuntingCityId, HuntingPlaceRow[]> {
  const map = new Map<HuntingCityId, HuntingPlaceRow[]>();
  for (const id of HUNTING_CITY_ORDER) map.set(id, []);
  for (const p of places) {
    const c = getHuntingCityId(p);
    map.get(c)!.push(p);
  }
  for (const list of map.values()) {
    list.sort((a, b) => a.sort_order - b.sort_order);
  }
  return map;
}
