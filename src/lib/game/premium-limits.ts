/** Depot row caps: free baseline + expanded depot for Premium (single depot only — no separate stash). */

export const DEPOT_MAX_ROWS_FREE = 100;
/** Premium accounts use one larger depot (+200 rows vs free). */
export const DEPOT_MAX_ROWS_PREMIUM = 300;

/** Bonus rows from PP purchases (`profiles.premium_depot_bonus_rows`), permanent per account. */
export function depotRowCap(isPremium: boolean, bonusRows = 0): number {
  const base = isPremium ? DEPOT_MAX_ROWS_PREMIUM : DEPOT_MAX_ROWS_FREE;
  return base + Math.max(0, bonusRows);
}
