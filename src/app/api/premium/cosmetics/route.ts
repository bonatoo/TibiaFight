import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getCharacterByUserId } from '@/lib/game/character-service';
import {
  isPremiumGlow,
  isPremiumMount,
  isPremiumOutfit,
  isPremiumTitle,
} from '@/lib/game/premium-cosmetics';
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

  const body = (await req.json().catch(() => null)) as {
    premium_cosmetic_title?: string | null;
    premium_name_glow?: string | null;
    premium_outfit_id?: string | null;
    premium_mount_id?: string | null;
  } | null;

  const title = body?.premium_cosmetic_title ?? undefined;
  const glow = body?.premium_name_glow ?? undefined;
  const outfit = body?.premium_outfit_id ?? undefined;
  const mount = body?.premium_mount_id ?? undefined;

  const { data: unlockRows } = await supabase
    .from('premium_cosmetic_unlocks')
    .select('cosmetic_id')
    .eq('user_id', user.id);
  const unlockedCosmetics = new Set(
    (unlockRows ?? []).map((r) => String((r as { cosmetic_id: string }).cosmetic_id)),
  );

  if (title !== undefined && title !== null && !premiumActive) {
    return NextResponse.json({ error: 'Premium Account required for titles.' }, { status: 403 });
  }
  if (glow !== undefined && glow !== null && !premiumActive) {
    return NextResponse.json({ error: 'Premium Account required for name glow.' }, { status: 403 });
  }
  if (outfit !== undefined && outfit !== null) {
    if (!premiumActive && !unlockedCosmetics.has(outfit)) {
      return NextResponse.json(
        { error: 'Unlock this outfit in the Premium Store or activate Premium Account.' },
        { status: 403 },
      );
    }
  }
  if (mount !== undefined && mount !== null) {
    if (!premiumActive && !unlockedCosmetics.has(mount)) {
      return NextResponse.json(
        { error: 'Unlock this mount in the Premium Store or activate Premium Account.' },
        { status: 403 },
      );
    }
  }

  if (title !== undefined && title !== null && !isPremiumTitle(title)) {
    return NextResponse.json({ error: 'Invalid title id.' }, { status: 400 });
  }
  if (outfit !== undefined && outfit !== null && !isPremiumOutfit(outfit)) {
    return NextResponse.json({ error: 'Invalid outfit id.' }, { status: 400 });
  }
  if (mount !== undefined && mount !== null && !isPremiumMount(mount)) {
    return NextResponse.json({ error: 'Invalid mount id.' }, { status: 400 });
  }
  if (glow !== undefined && glow !== null && !isPremiumGlow(glow)) {
    return NextResponse.json({ error: 'Invalid glow colour.' }, { status: 400 });
  }

  const me = await getCharacterByUserId(supabase, user.id);
  if (!me) return NextResponse.json({ error: 'No character' }, { status: 400 });

  const patch: Record<string, string | null> = {};
  if (title !== undefined) patch.premium_cosmetic_title = title;
  if (glow !== undefined) patch.premium_name_glow = glow;
  if (outfit !== undefined) patch.premium_outfit_id = outfit;
  if (mount !== undefined) patch.premium_mount_id = mount;

  if (Object.keys(patch).length === 0) {
    return NextResponse.json({ error: 'No fields to update' }, { status: 400 });
  }

  await supabase.from('characters').update(patch).eq('id', me.id);

  return NextResponse.json({ ok: true });
}
