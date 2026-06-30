'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { CharacterRow } from '@/lib/game/character-service';
import { VOCATIONS, type Vocation } from '@/lib/tibia/vocations';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { VocationSprite } from '@/components/vocation-sprite';
import { PremiumCharacterBadge } from '@/components/game/premium-character-badge';
import { usePremiumStatus } from '@/hooks/use-premium-status';
import { Crown, Eye, History as HistoryIcon, ScrollText, Swords } from 'lucide-react';
import { cn, formatNumber } from '@/lib/utils';

export interface BattleHistoryItem {
  id: string;
  attacker_id: string;
  defender_id: string;
  winner_id: string | null;
  xp_attacker: number;
  xp_defender: number;
  gold_attacker: number;
  created_at: string;
  attacker?: { name: string; vocation: Vocation; level: number };
  defender?: { name: string; vocation: Vocation; level: number };
}

interface Props {
  character: CharacterRow;
  history: BattleHistoryItem[];
  initialTab?: 'arena' | 'history';
  premiumActive: boolean;
}

/**
 * Arena landing page with two sub-tabs:
 *   - "Arena"   — find opponents, queue, get pulled into incoming fights.
 *   - "History" — past battle logs (formerly its own /history page).
 */
export function ArenaClient({ character, history, initialTab = 'arena', premiumActive }: Props) {
  const router = useRouter();
  const [tab, setTab] = useState<'arena' | 'history'>(initialTab);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [incoming, setIncoming] = useState<{ session_id: string; is_attacker: boolean } | null>(null);
  const lastSeen = useRef<string | null>(null);

  // Defender notifier — poll every 2.5s for a new battle session row.
  useEffect(() => {
    let cancelled = false;
    const tick = async () => {
      try {
        const res = await fetch('/api/arena/active', { cache: 'no-store' });
        if (!res.ok) return;
        const json = (await res.json()) as { session_id: string | null; is_attacker?: boolean };
        if (cancelled || !json.session_id) return;
        if (lastSeen.current === json.session_id) return;
        lastSeen.current = json.session_id;
        if (json.is_attacker) return;
        setIncoming({ session_id: json.session_id, is_attacker: false });
      } catch {
        // ignore
      }
    };
    const handle = setInterval(tick, 2500);
    return () => {
      cancelled = true;
      clearInterval(handle);
    };
  }, []);

  async function fight() {
    setBusy(true);
    setError(null);
    const res = await fetch('/api/arena/queue', { method: 'POST' });
    const json = await res.json();
    setBusy(false);
    if (!res.ok) {
      setError(json.error ?? 'Could not start battle.');
      return;
    }
    if (json.session_id) {
      lastSeen.current = json.session_id;
      router.push(`/arena/battle/${json.session_id}`);
    } else {
      setError('Battle finished but no session id was returned.');
    }
  }

  const v = VOCATIONS[character.vocation as Vocation];
  const premiumLive = usePremiumStatus(premiumActive);

  return (
    <div className="space-y-3">
      <div className="tibia-panel inline-flex w-full max-w-lg gap-1 p-1">
        <TabButton
          active={tab === 'arena'}
          onClick={() => setTab('arena')}
          icon={<Swords className="h-3.5 w-3.5" />}
          label="Arena"
        />
        <TabButton
          active={tab === 'history'}
          onClick={() => setTab('history')}
          icon={<HistoryIcon className="h-3.5 w-3.5" />}
          label={`Battle History (${history.length})`}
        />
      </div>

      {tab === 'arena' ? (
        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Arena</CardTitle>
            </CardHeader>
            <CardContent>
              <div
                className={cn(
                  'flex flex-wrap items-center justify-between gap-3 rounded-lg',
                  premiumLive &&
                    'border border-[#FFD700]/35 bg-[#1a1428]/40 p-3 shadow-[0_0_22px_rgba(255,215,0,0.12)] ring-1 ring-[#FFD700]/15',
                  !premiumLive && 'py-1',
                )}
              >
                <div className="flex items-center gap-3">
                  <VocationSprite vocation={character.vocation as Vocation} size={56} />
                  <div className="min-w-0">
                    {premiumLive ? (
                      <div className="mb-1 flex items-center gap-1">
                        <Crown className="h-3.5 w-3.5 shrink-0 text-[#FFD700]" aria-hidden />
                        <span className="text-[9px] font-bold uppercase tracking-[0.18em] text-[#FFD700]">
                          Premium Account
                        </span>
                      </div>
                    ) : null}
                    <PremiumCharacterBadge
                      character={character}
                      premiumActive={premiumLive}
                      nameClassName="font-pixel text-base uppercase text-[var(--accent-strong)]"
                    />
                    <p className="text-xs text-[var(--foreground)]/70">
                      {v.name} · lvl {character.level} · {formatNumber(character.gold)} gp
                    </p>
                  </div>
                </div>
                <Button size="lg" onClick={fight} disabled={busy}>
                  <Swords className="h-4 w-4" />
                  {busy ? 'Searching opponent…' : 'Find Opponent'}
                </Button>
              </div>
              {error && <p className="mt-2 text-xs text-red-300">{error}</p>}
              <p className="mt-3 text-xs text-[var(--foreground)]/60">
                Battles are auto-resolved using authentic Tibia combat formulas. Both fighters watch
                the same live battle screen.{' '}
                <span className="text-fuchsia-300">PvP rune stake:</span> the loser drops every rune
                they brought — the winner walks away with all of them.
              </p>
            </CardContent>
          </Card>

          {incoming && (
            <Card className="border-cyan-400/50">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-cyan-200">
                  <Eye className="h-4 w-4" /> Someone challenged you!
                </CardTitle>
              </CardHeader>
              <CardContent className="flex items-center justify-between gap-3">
                <p className="text-sm">A new arena battle just started against you. Watch it live.</p>
                <Button onClick={() => router.push(`/arena/battle/${incoming.session_id}`)}>
                  Watch Live
                </Button>
              </CardContent>
            </Card>
          )}
        </div>
      ) : (
        <HistoryPanel history={history} viewerId={character.id} />
      )}
    </div>
  );
}

function TabButton({
  active, onClick, icon, label,
}: { active: boolean; onClick: () => void; icon: React.ReactNode; label: string }) {
  return (
    <button
      onClick={onClick}
      className={cn(
        'flex flex-1 items-center justify-center gap-2 rounded px-3 py-2 text-xs font-semibold uppercase tracking-wide transition',
        active
          ? 'bg-[var(--accent)] text-[var(--background)]'
          : 'text-[var(--foreground)]/70 hover:bg-[var(--panel-border)]/40',
      )}
    >
      {icon}
      {label}
    </button>
  );
}

function HistoryPanel({ history, viewerId }: { history: BattleHistoryItem[]; viewerId: string }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <ScrollText className="h-4 w-4" /> Battle History
        </CardTitle>
      </CardHeader>
      <CardContent>
        {history.length === 0 ? (
          <p className="text-xs text-[var(--foreground)]/60">
            No battles yet — head back to the Arena tab and queue!
          </p>
        ) : (
          <ul className="space-y-1">
            {history.map((log) => {
              const isAttacker = log.attacker_id === viewerId;
              const opponent = isAttacker ? log.defender : log.attacker;
              const won = log.winner_id === viewerId;
              const draw = log.winner_id === null;
              const xp = isAttacker ? log.xp_attacker : log.xp_defender;
              return (
                <li
                  key={log.id}
                  className="tibia-panel-inset flex flex-wrap items-center justify-between gap-2 p-2 text-xs"
                >
                  <div className="flex items-center gap-2">
                    <span className="text-xl">{opponent ? VOCATIONS[opponent.vocation].emoji : '❓'}</span>
                    <div>
                      <p className="font-pixel text-sm uppercase text-[var(--accent-strong)]">
                        vs {opponent?.name ?? 'Unknown'}
                      </p>
                      <p className="text-[10px] uppercase text-[var(--foreground)]/60">
                        {opponent ? `${VOCATIONS[opponent.vocation].name} lvl ${opponent.level}` : ''} ·{' '}
                        {new Date(log.created_at).toLocaleString()}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <span
                      className={
                        draw
                          ? 'text-[var(--foreground)]/60'
                          : won
                            ? 'text-emerald-300'
                            : 'text-red-300'
                      }
                    >
                      {draw ? 'Draw' : won ? 'Victory' : 'Defeat'}
                    </span>
                    <span className="text-amber-300">+{formatNumber(xp)} xp</span>
                    {won && log.gold_attacker > 0 && (
                      <span className="text-yellow-300">+{log.gold_attacker} gp</span>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
