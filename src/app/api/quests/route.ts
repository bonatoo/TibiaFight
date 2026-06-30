import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getCharacterByUserId } from '@/lib/game/character-service';
import {
  FIRST_WIN_GOLD_BONUS,
  FIRST_WIN_XP_BONUS,
  getTodayQuestsForCharacter,
  utcDateString,
} from '@/lib/game/daily-quests';
import type { Vocation } from '@/lib/tibia/vocations';

export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });

  const me = await getCharacterByUserId(supabase, user.id);
  if (!me) return NextResponse.json({ error: 'No character' }, { status: 400 });

  const today = utcDateString();
  const quests = await getTodayQuestsForCharacter(supabase, me.id, me.vocation as Vocation, today);

  return NextResponse.json({
    date: today,
    quests,
    first_win: {
      already_claimed: me.last_first_win_date === today,
      xp: FIRST_WIN_XP_BONUS,
      gold: FIRST_WIN_GOLD_BONUS,
    },
  });
}
