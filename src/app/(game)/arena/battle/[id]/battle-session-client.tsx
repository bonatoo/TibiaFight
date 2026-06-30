'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { BattleViewer, type ViewerCombatant } from '@/components/battle-viewer';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Coins, Eye, Swords, Trophy, Sparkles } from 'lucide-react';
import type { BattleResult, RoundEntry } from '@/lib/tibia/combat';

interface SessionRow {
  id: string;
  attacker_id: string;
  defender_id: string;
  status: string;
  winner_id: string | null;
  total_rounds: number;
  log: RoundEntry[];
  attacker_snapshot: ViewerCombatant & { is_ai?: boolean };
  defender_snapshot: ViewerCombatant & { is_ai?: boolean };
  rewards: {
    xp_attacker: number;
    xp_defender: number;
    gold_attacker: number;
    leveled_up: boolean;
    new_level: number;
    damage_dealt: number;
    runes_won_from_opponent?: Record<string, number>;
    runes_lost_to_opponent?: Record<string, number>;
  };
  rune_transfer?: { to_winner?: Record<string, number>; winner_id?: string };
  created_at: string;
}

interface Props {
  sessionId: string;
  viewerId: string;
  initial: SessionRow;
}

const RUNE_NAMES: Record<string, string> = {
  ih_rune: 'Intense Healing',
  uh_rune: 'Ultimate Healing',
  hmm_rune: 'Heavy Magic Missile',
  sd_rune: 'Sudden Death',
  gfb_rune: 'Great Fireball',
};

/**
 * Renders the canonical battle log on both attacker's and defender's screen.
 *
 * The session row is fetched once on the server; the client lightly polls
 * /api/arena/session/:id every 2s in case the server later supports a
 * progressive (round-by-round) write strategy. Today the row is written in
 * one shot — the polling just lets a defender who joined late catch up
 * gracefully if their initial fetch happened before the row was committed.
 */
export function BattleSessionClient({ sessionId, viewerId, initial }: Props) {
  const router = useRouter();
  const [session, setSession] = useState<SessionRow>(initial);
  const [finished, setFinished] = useState(initial.status === 'completed');

  useEffect(() => {
    if (session.status === 'completed') return;
    let cancelled = false;
    const tick = async () => {
      try {
        const res = await fetch(`/api/arena/session/${sessionId}`, { cache: 'no-store' });
        if (!res.ok) return;
        const json = await res.json();
        if (cancelled) return;
        setSession(json.session as SessionRow);
      } catch {
        // ignore network blips
      }
    };
    const handle = setInterval(tick, 2000);
    return () => {
      cancelled = true;
      clearInterval(handle);
    };
  }, [sessionId, session.status]);

  const isAttacker = viewerId === session.attacker_id;
  const isWinner = session.winner_id === viewerId;
  const isDraw = session.winner_id === null;
  const result: BattleResult = {
    winnerId: session.winner_id,
    rounds: session.log,
    finalHp: {},
    finalMana: {},
    totalRounds: session.total_rounds,
    skillGains: {},
    runesUsed: {},
  };

  const wonFromOpp = session.rewards.runes_won_from_opponent ?? {};
  const lostToOpp = session.rewards.runes_lost_to_opponent ?? {};
  const myRuneSwingPositive = isWinner ? wonFromOpp : {};
  const myRuneSwingNegative = !isWinner && !isDraw ? lostToOpp : {};

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Eye className="h-4 w-4 text-cyan-300" />
            Live Battle — both combatants are watching this fight
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="mb-2 flex items-center justify-between text-xs text-[var(--foreground)]/70">
            <span>You are {isAttacker ? 'the attacker' : 'the defender'}.</span>
            <span>Session #{sessionId.slice(0, 8)}</span>
          </div>
          <BattleViewer
            attacker={session.attacker_snapshot}
            defender={session.defender_snapshot}
            result={result}
            onFinish={() => setFinished(true)}
          />
        </CardContent>
      </Card>

      {finished && (
        <Card>
          <CardHeader>
            <CardTitle>Battle Over</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <Stat
                icon={<Trophy className="h-4 w-4" />}
                label="Result"
                value={isDraw ? 'Draw' : isWinner ? 'Victory' : 'Defeat'}
                highlight={isWinner ? 'text-emerald-300' : isDraw ? 'text-amber-300' : 'text-red-300'}
              />
              <Stat
                icon={<Swords className="h-4 w-4" />}
                label="XP gained"
                value={`+${isAttacker ? session.rewards.xp_attacker : session.rewards.xp_defender}`}
                highlight="text-amber-300"
              />
              <Stat
                icon={<Coins className="h-4 w-4" />}
                label="Gold gained"
                value={`+${isAttacker ? session.rewards.gold_attacker : 0}`}
                highlight="text-yellow-300"
              />
              {session.rewards.leveled_up && isAttacker && (
                <p className="sm:col-span-3 text-center font-pixel text-sm uppercase text-emerald-300">
                  You advanced to level {session.rewards.new_level}!
                </p>
              )}
              {Object.keys(myRuneSwingPositive).length > 0 && (
                <RuneSwing label="Runes looted from your foe" runes={myRuneSwingPositive} positive />
              )}
              {Object.keys(myRuneSwingNegative).length > 0 && (
                <RuneSwing label="Runes lost to the victor" runes={myRuneSwingNegative} positive={false} />
              )}
            </div>
            <div className="mt-4 flex justify-center gap-2">
              <Button variant="ghost" onClick={() => router.refresh()}>Refresh</Button>
              <Link href="/arena" className="inline-block">
                <Button>Back to Arena</Button>
              </Link>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

function Stat({
  icon, label, value, highlight,
}: { icon: React.ReactNode; label: string; value: string; highlight?: string }) {
  return (
    <div className="tibia-panel-inset flex items-center justify-between p-3 text-sm">
      <span className="flex items-center gap-2 text-[var(--foreground)]/60">
        {icon}
        {label}
      </span>
      <span className={`font-pixel ${highlight ?? 'text-[var(--accent-strong)]'}`}>{value}</span>
    </div>
  );
}

function RuneSwing({ label, runes, positive }: { label: string; runes: Record<string, number>; positive: boolean }) {
  return (
    <div className={`tibia-panel-inset sm:col-span-3 p-3 text-sm ${positive ? 'border-fuchsia-400/40' : 'border-red-400/40'}`}>
      <div className="mb-1 flex items-center gap-2 text-xs uppercase text-[var(--foreground)]/60">
        <Sparkles className="h-3 w-3" />
        {label}
      </div>
      <ul className="flex flex-wrap gap-2 text-xs">
        {Object.entries(runes).map(([id, qty]) => (
          <li
            key={id}
            className={`rounded border px-2 py-1 ${positive ? 'border-fuchsia-400/50 text-fuchsia-200' : 'border-red-400/50 text-red-200'}`}
          >
            {RUNE_NAMES[id] ?? id} × {qty}
          </li>
        ))}
      </ul>
    </div>
  );
}
