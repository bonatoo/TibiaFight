import 'server-only';

import type { SupabaseClient } from '@supabase/supabase-js';
import type { PremiumStoreSku } from './premium-store-catalog';

export const LEDGER_KIND_STRIPE_PACKAGE = 'stripe_package';
export const LEDGER_KIND_STORE_PURCHASE = 'store_purchase';
export const LEDGER_KIND_REFUND = 'refund';

/** Human-readable store labels for ledger lines (matches Premium Store copy). */
export const PREMIUM_STORE_LEDGER_LABEL: Record<PremiumStoreSku, string> = {
  PREM_1M: '1 Month Premium',
  PREM_3M: '3 Months Premium',
  PREM_6M: '6 Months Premium',
  BOOST_XP_7D: 'XP Boost (7 days)',
  BOOST_LOOT_7D: 'Loot Boost (7 days)',
  BOOST_LEVEL_ONCE: 'Instant Level +1',
  DEPOT_PLUS_100_ROWS: 'Depot +100 rows',
  UNLOCK_OUTFIT_GOLDEN_KNIGHT: 'Golden Knight outfit',
  UNLOCK_OUTFIT_ROYAL_DRAGON_SLAYER: 'Royal Dragon Slayer outfit',
  UNLOCK_MOUNT_GOLDEN_DRAGON: 'Golden Dragon mount',
  UNLOCK_MOUNT_SHADOW_PEGASUS: 'Shadow Pegasus mount',
  UNLOCK_MOUNT_ROYAL_WAR_HORSE: 'Royal War Horse mount',
};

export function ledgerLineStripePackage(points: number): string {
  return `+${points} PP – Bought package`;
}

export function ledgerLineStorePurchase(cost: number, sku: PremiumStoreSku): string {
  return `-${cost} PP – ${PREMIUM_STORE_LEDGER_LABEL[sku]}`;
}

export function ledgerLineRefund(cost: number): string {
  return `+${cost} PP – Purchase refunded`;
}

/** Best-effort audit trail; failures are logged and do not roll back PP movements. */
export async function appendPremiumPointsLedger(
  service: SupabaseClient,
  row: {
    userId: string;
    delta: number;
    description: string;
    kind: string;
  },
): Promise<void> {
  const { error } = await service.from('premium_points_ledger').insert({
    user_id: row.userId,
    delta: row.delta,
    description: row.description,
    kind: row.kind,
  });
  if (error) {
    console.error('[premium-points-ledger] insert failed', error);
  }
}
