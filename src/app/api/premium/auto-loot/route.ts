import { NextResponse } from 'next/server';
import { createClient, createServiceClient } from '@/lib/supabase/server';
import { parseAutoLootFilter } from '@/lib/game/premium-auto-loot';
import { isPremiumActiveAt, loadPremiumContext } from '@/lib/game/premium-service';

export async function PATCH(req: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });

  const now = new Date();
  const { entitlements } = await loadPremiumContext(supabase, user.id, now);
  const premiumActive = isPremiumActiveAt(entitlements?.premium_expires_at ?? null, now);
  if (!premiumActive) {
    return NextResponse.json({ error: 'Premium Account required for auto-loot.' }, { status: 403 });
  }

  const body = (await req.json().catch(() => null)) as { filter?: unknown } | null;
  const parsed = parseAutoLootFilter(body?.filter ?? null);
  if (!parsed) return NextResponse.json({ error: 'Invalid filter payload.' }, { status: 400 });

  const service = createServiceClient();
  await service
    .from('premium_entitlements')
    .update({
      auto_loot_filter: parsed,
      updated_at: new Date().toISOString(),
    })
    .eq('user_id', user.id);

  return NextResponse.json({ ok: true, filter: parsed });
}
