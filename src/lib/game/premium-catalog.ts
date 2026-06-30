/** Stripe Price IDs configured in dashboard — prefer env per SKU. */
export const PREMIUM_SKUS = [
  'PREM_1M',
  'PREM_3M',
  'PREM_6M',
  'BOOST_XP_7D',
  'BOOST_LOOT_7D',
  'BOOST_LEVEL_ONCE',
] as const;

export type PremiumSku = (typeof PREMIUM_SKUS)[number];

/** Direct Stripe subscriptions (legacy fallback). PP store uses the same SKU keys for time grants. */
export const LEGACY_SUBSCRIPTION_SKUS = ['PREM_1M', 'PREM_3M', 'PREM_6M'] as const satisfies readonly PremiumSku[];
export type LegacySubscriptionSku = (typeof LEGACY_SUBSCRIPTION_SKUS)[number];

export function isLegacySubscriptionSku(s: string): s is LegacySubscriptionSku {
  return (LEGACY_SUBSCRIPTION_SKUS as readonly string[]).includes(s);
}

export function skuPremiumDays(sku: PremiumSku): number | null {
  switch (sku) {
    case 'PREM_1M':
      return 30;
    case 'PREM_3M':
      return 90;
    case 'PREM_6M':
      return 180;
    default:
      return null;
  }
}

export function skuBoostDurationHours(sku: PremiumSku): number | null {
  switch (sku) {
    case 'BOOST_XP_7D':
    case 'BOOST_LOOT_7D':
      return 24 * 7;
    default:
      return null;
  }
}
