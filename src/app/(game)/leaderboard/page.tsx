import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { getCharacterByUserId } from '@/lib/game/character-service';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { VOCATIONS, type Vocation } from '@/lib/tibia/vocations';
import { cn, formatNumber } from '@/lib/utils';

interface Row {
  id: string;
  name: string;
  vocation: Vocation;
  level: number;
  experience: number;
  wins: number;
  losses: number;
  is_ai: boolean;
}

export default async function LeaderboardPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/login');
  const me = await getCharacterByUserId(supabase, user.id);
  if (!me) redirect('/create');

  const { data } = await supabase
    .from('characters')
    .select('id, name, vocation, level, experience, wins, losses, is_ai')
    .order('level', { ascending: false })
    .order('experience', { ascending: false })
    .limit(50);

  const rows = (data as Row[]) ?? [];

  return (
    <Card>
      <CardHeader>
        <CardTitle>Hall of Champions</CardTitle>
      </CardHeader>
      <CardContent>
        <table className="w-full text-xs">
          <thead className="text-[10px] uppercase text-[var(--accent)]">
            <tr>
              <th className="py-1 text-left">#</th>
              <th className="py-1 text-left">Name</th>
              <th className="py-1 text-left">Vocation</th>
              <th className="py-1 text-right">Lvl</th>
              <th className="py-1 text-right">XP</th>
              <th className="py-1 text-right">W</th>
              <th className="py-1 text-right">L</th>
              <th className="py-1 text-right">WR</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => {
              const total = r.wins + r.losses;
              const wr = total === 0 ? '—' : `${Math.round((r.wins / total) * 100)}%`;
              const isMe = r.id === me.id;
              return (
                <tr
                  key={r.id}
                  className={cn(
                    'border-t border-[var(--panel-border)]/50',
                    isMe && 'bg-[var(--accent)]/15',
                  )}
                >
                  <td className="py-1.5">{i + 1}</td>
                  <td className="py-1.5 font-semibold text-[var(--accent-strong)]">
                    {r.name} {r.is_ai && <span className="text-[10px] text-[var(--foreground)]/40">(bot)</span>}
                  </td>
                  <td className="py-1.5">
                    <span className={VOCATIONS[r.vocation].color}>
                      {VOCATIONS[r.vocation].emoji} {VOCATIONS[r.vocation].name}
                    </span>
                  </td>
                  <td className="py-1.5 text-right">{r.level}</td>
                  <td className="py-1.5 text-right">{formatNumber(r.experience)}</td>
                  <td className="py-1.5 text-right text-emerald-300">{r.wins}</td>
                  <td className="py-1.5 text-right text-red-300">{r.losses}</td>
                  <td className="py-1.5 text-right">{wr}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </CardContent>
    </Card>
  );
}
