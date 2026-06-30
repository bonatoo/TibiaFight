import { NextResponse } from 'next/server';
import { createClient, createServiceClient } from '@/lib/supabase/server';
import {
  VOCATIONS,
  maxHp,
  maxMana,
  STARTING_LEVEL,
  STARTING_EXPERIENCE,
  type Vocation,
} from '@/lib/tibia/vocations';

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });

  const body = await request.json().catch(() => null);
  const name = typeof body?.name === 'string' ? body.name.trim() : '';
  const vocation = body?.vocation as Vocation;

  if (!name || name.length < 3 || name.length > 20) {
    return NextResponse.json({ error: 'Name must be 3-20 characters.' }, { status: 400 });
  }
  if (!VOCATIONS[vocation]) {
    return NextResponse.json({ error: 'Invalid vocation.' }, { status: 400 });
  }

  const { data: existing } = await supabase
    .from('characters')
    .select('id')
    .eq('user_id', user.id)
    .maybeSingle();
  if (existing) {
    return NextResponse.json({ error: 'You already have a character.' }, { status: 409 });
  }

  const { data: nameClash } = await supabase
    .from('characters')
    .select('id')
    .eq('name', name)
    .maybeSingle();
  if (nameClash) {
    return NextResponse.json({ error: 'That name is already taken.' }, { status: 409 });
  }

  const v = VOCATIONS[vocation];
  // Tibia 7.4: every character spawns at level 8 with 4200 XP, 185 HP, 35 mana
  // regardless of vocation. Only post-level-8 gains differ per vocation.
  const insert = {
    user_id: user.id,
    name,
    vocation,
    level: STARTING_LEVEL,
    experience: STARTING_EXPERIENCE,
    gold: 100,
    hp_current: maxHp(vocation, STARTING_LEVEL),
    mana_current: maxMana(vocation, STARTING_LEVEL),
    skills: v.startingSkills,
  };

  const { data: created, error } = await supabase
    .from('characters')
    .insert(insert)
    .select()
    .single();

  if (error || !created) {
    return NextResponse.json({ error: error?.message ?? 'Insert failed.' }, { status: 500 });
  }

  // Seed starting equipment via service client (bypasses RLS for inventory bootstrap).
  const service = createServiceClient();
  const startingRows = v.startingItems.map((itemId, idx) => ({
    character_id: created.id,
    item_id: itemId,
    quantity: 1,
    equipped_slot:
      itemId.includes('shield') || itemId === 'spellbook'
        ? 'shield'
        : itemId.includes('boots')
          ? 'boots'
          : itemId.includes('legs')
            ? 'legs'
            : itemId.includes('robe') || itemId.includes('armor')
              ? 'armor'
              : itemId.includes('helmet') || itemId === 'mages_hat'
                ? 'helmet'
                : idx === 0
                  ? 'weapon'
                  : null,
  }));
  await service.from('inventory').insert(startingRows);

  // Mark profile as having a character.
  await service.from('profiles').update({ has_character: true }).eq('id', user.id);

  return NextResponse.json({ ok: true, character: created });
}
