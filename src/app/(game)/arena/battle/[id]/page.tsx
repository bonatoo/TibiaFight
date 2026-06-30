import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { getCharacterByUserId } from '@/lib/game/character-service';
import { BattleSessionClient } from './battle-session-client';

export default async function ArenaBattlePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/login');

  const me = await getCharacterByUserId(supabase, user.id);
  if (!me) redirect('/dashboard');

  const { data } = await supabase
    .from('battle_sessions')
    .select('*')
    .eq('id', id)
    .maybeSingle();

  if (!data || (data.attacker_id !== me.id && data.defender_id !== me.id)) {
    redirect('/arena');
  }

  return <BattleSessionClient sessionId={id} viewerId={me.id} initial={data} />;
}
