import { NextResponse } from 'next/server';
import { createClient, createServiceClient } from '@/lib/supabase/server';
import { getCharacterByUserId } from '@/lib/game/character-service';
import {
  getTodayQuestsForCharacter,
  utcDateString,
} from '@/lib/game/daily-quests';
import { levelFromExp, maxHp, maxMana, type Vocation } from '@/lib/tibia/vocations';
import {
  isPremiumActiveAt,
  loadPremiumContext,
} from '@/lib/game/premium-service';

export async function POST(req: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });

  const body = (await req.json().catch(() => ({}))) as { quest_id?: string };
  const questId = body.quest_id;
  if (!questId) return NextResponse.json({ error: 'quest_id required' }, { status: 400 });

  const me = await getCharacterByUserId(supabase, user.id);
  if (!me) return NextResponse.json({ error: 'No character' }, { status: 400 });

  const today = utcDateString();
  const quests = await getTodayQuestsForCharacter(supabase, me.id, me.vocation as Vocation, today);
  const target = quests.find((q) => q.quest.id === questId);
  if (!target) return NextResponse.json({ error: 'Quest not active today' }, { status: 404 });
  if (target.claimed) return NextResponse.json({ error: 'Already claimed' }, { status: 409 });
  if (!target.completed)
    return NextResponse.json({ error: 'Quest not yet complete' }, { status: 400 });

  const service = createServiceClient();

  const { entitlements } = await loadPremiumContext(service, user.id);
  const premium = isPremiumActiveAt(entitlements?.premium_expires_at ?? null);

  const xpReward = target.quest.reward_xp * (premium ? 2 : 1);
  const goldReward = target.quest.reward_gold * (premium ? 2 : 1);

  const newExp = me.experience + xpReward;
  const newLevel = levelFromExp(newExp);
  const leveledUp = newLevel > me.level;
  const newGold = me.gold + goldReward;

  await service
    .from('characters')
    .update({
      experience: newExp,
      level: newLevel,
      gold: newGold,
      hp_current: leveledUp ? maxHp(me.vocation as Vocation, newLevel) : me.hp_current,
      mana_current: leveledUp ? maxMana(me.vocation as Vocation, newLevel) : me.mana_current,
      updated_at: new Date().toISOString(),
    })
    .eq('id', me.id);

  await service
    .from('daily_progress')
    .upsert(
      {
        character_id: me.id,
        quest_id: target.quest.id,
        quest_date: today,
        progress: target.progress,
        claimed: true,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'character_id,quest_id,quest_date' },
    );

  return NextResponse.json({
    quest_id: target.quest.id,
    reward: { xp: xpReward, gold: goldReward },
    premium_daily_bonus: premium,
    new_level: newLevel,
    leveled_up: leveledUp,
  });
}
