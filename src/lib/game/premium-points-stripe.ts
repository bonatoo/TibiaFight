import 'server-only';

import type { SupabaseClient } from '@supabase/supabase-js';
import type { PremiumPointsPackageSku } from './premium-store-catalog';
import { pointsGrantedForPackage } from './premium-store-catalog';
import {
  appendPremiumPointsLedger,
  LEDGER_KIND_STRIPE_PACKAGE,
  ledgerLineStripePackage,
} from './premium-points-ledger';

export async function fulfillPremiumPointsStripeSession(
  service: SupabaseClient,
  opts: { sessionId: string; userId: string; packageSku: PremiumPointsPackageSku },
): Promise<{ ok: true } | { error: string }> {
  const points = pointsGrantedForPackage(opts.packageSku);
  const { data: raw, error } = await service.rpc('fulfill_stripe_pp_session', {
    p_session_id: opts.sessionId,
    p_user_id: opts.userId,
    p_points: points,
  });
  if (error) return { error: error.message };
  const parsed = raw as { ok?: boolean; duplicate?: boolean; error?: string } | null;
  if (!parsed?.ok) return { error: parsed?.error ?? 'Fulfillment failed.' };
  if (!parsed.duplicate) {
    await appendPremiumPointsLedger(service, {
      userId: opts.userId,
      delta: points,
      description: ledgerLineStripePackage(points),
      kind: LEDGER_KIND_STRIPE_PACKAGE,
    });
  }
  return { ok: true };
}
