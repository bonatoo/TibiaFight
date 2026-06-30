'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Bar } from '@/components/ui/bar';
import { cn, formatNumber } from '@/lib/utils';
import { Crown, Flame, Gift, Skull, Swords, Timer, Trophy, X } from 'lucide-react';
import type { CharacterRow } from '@/lib/game/character-service';
import type {
  BossInfoView,
  BossLeaderboardEntry,
  PendingReward,
} from '@/lib/game/boss-service';
import type { BossAttemptResult, BossLogEntry } from '@/lib/tibia/boss-simulator';

interface AttackResp {
  attempt: BossAttemptResult;
  boss_hp_before: number;
  boss_hp_after: number;
  boss_defeated: boolean;
  attempts_remaining: number;
  rewards_distributed: number;
}

const ELEMENT_STYLES: Record<string, { bg: string; text: string; label: string }> = {
  physical: { bg: 'bg-stone-900/50', text: 'text-stone-300', label: 'Physical' },
  fire:     { bg: 'bg-rose-950/60',  text: 'text-rose-300',   label: 'Fire' },
  energy:   { bg: 'bg-sky-950/60',   text: 'text-sky-300',    label: 'Energy' },
  ice:      { bg: 'bg-cyan-950/60',  text: 'text-cyan-300',   label: 'Ice' },
  death:    { bg: 'bg-purple-950/60',text: 'text-purple-300', label: 'Death' },
};

function formatTimeLeft(endsAt: string): string {
  const now = Date.now();
  const delta = Math.max(0, new Date(endsAt).getTime() - now);
  const h = Math.floor(delta / 3600000);
  const m = Math.floor((delta % 3600000) / 60000);
  if (h === 0 && m === 0) return 'ending';
  if (h === 0) return `${m}m`;
  return `${h}h ${m}m`;
}

export function BossClient({
  character,
  initialInfo,
}: {
  character: CharacterRow;
  initialInfo: BossInfoView;
}) {
  const router = useRouter();
  const [info, setInfo] = useState<BossInfoView>(initialInfo);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastAttempt, setLastAttempt] = useState<AttackResp | null>(null);
  const [, setTick] = useState(0);

  // Refresh countdown every 30s.
  useEffect(() => {
    const id = setInterval(() => setTick((v) => v + 1), 30000);
    return () => clearInterval(id);
  }, []);

  const refresh = useCallback(async () => {
    try {
      const res = await fetch('/api/boss/active', { cache: 'no-store' });
      const json = await res.json();
      if (!res.ok) return;
      setInfo(json as BossInfoView);
    } catch {
      /* ignore */
    }
  }, []);

  // Poll leaderboard every 20s.
  useEffect(() => {
    if (!info.boss) return;
    const id = setInterval(() => void refresh(), 20000);
    return () => clearInterval(id);
  }, [info.boss, refresh]);

  const attack = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/boss/attack', { method: 'POST' });
      const json = (await res.json()) as AttackResp | { error: string };
      if (!res.ok) {
        setError((json as { error: string }).error ?? 'Attack failed');
        return;
      }
      setLastAttempt(json as AttackResp);
      await refresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const claim = async (rewardId: string) => {
    try {
      const res = await fetch('/api/boss/claim', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reward_id: rewardId }),
      });
      if (!res.ok) return;
      await refresh();
      router.refresh();
    } catch {
      /* ignore */
    }
  };

  const boss = info.boss;
  const elementStyle = useMemo(
    () => (boss ? ELEMENT_STYLES[boss.element] ?? ELEMENT_STYLES.physical : ELEMENT_STYLES.physical),
    [boss],
  );

  if (!boss) {
    return (
      <div className="space-y-4">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Skull className="h-4 w-4 text-rose-400" />
              World Bosses
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-sm text-[var(--foreground)]/70">
              No boss currently active. The next one emerges on the upcoming Monday
              or Thursday at 20:00 UTC. Sharpen your blade.
            </p>
          </CardContent>
        </Card>
        {info.pending_rewards.length > 0 && (
          <RewardsInbox rewards={info.pending_rewards} onClaim={claim} />
        )}
      </div>
    );
  }

  const hpPct = (boss.current_hp / boss.max_hp) * 100;
  const timeLeft = formatTimeLeft(boss.ends_at);
  const belowMinLevel = character.level < boss.min_level;
  const defeated = boss.status === 'defeated';

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-2">
              <Skull className="h-4 w-4 text-rose-400" />
              <span>World Boss</span>
            </span>
            <span className="font-pixel text-xs text-[var(--accent)]">
              <Timer className="inline h-3 w-3" /> {timeLeft}
            </span>
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex items-start gap-3">
            <div
              className={cn(
                'flex h-20 w-20 shrink-0 items-center justify-center rounded-md border border-[var(--panel-border)]',
                elementStyle.bg,
              )}
            >
              <Flame className={cn('h-10 w-10', elementStyle.text)} />
            </div>
            <div className="min-w-0 flex-1">
              <p className="font-pixel text-lg uppercase text-[var(--accent-strong)]">
                {boss.name}
              </p>
              <p className="mt-1 text-xs text-[var(--foreground)]/70">
                Tier requires level {boss.min_level}+ ·{' '}
                <span className={elementStyle.text}>{elementStyle.label}</span>
              </p>
              <div className="mt-2">
                <Bar
                  value={boss.current_hp}
                  max={boss.max_hp}
                  type="hp"
                  label={`${formatNumber(boss.current_hp)} / ${formatNumber(boss.max_hp)} HP (${Math.floor(hpPct)}%)`}
                />
              </div>
              <p className="mt-1 text-[10px] uppercase tracking-wider text-[var(--foreground)]/50">
                {info.total_participants} heroes engaged · {formatNumber(Number(boss.total_damage))} total damage
              </p>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-2">
            {defeated ? (
              <span className="font-pixel text-sm uppercase text-emerald-300">
                <Trophy className="mr-1 inline h-4 w-4" /> Defeated
              </span>
            ) : (
              <Button onClick={() => void attack()} disabled={busy || belowMinLevel || info.attempts_remaining <= 0}>
                <Swords className="h-4 w-4" />
                {busy
                  ? 'Attacking...'
                  : belowMinLevel
                    ? `Need lvl ${boss.min_level}`
                    : info.attempts_remaining <= 0
                      ? 'No attempts left today'
                      : 'Engage Boss'}
              </Button>
            )}
            <span className="text-xs text-[var(--foreground)]/70">
              Attempts today: {info.my_attempts_today} / 3
            </span>
            {error && <span className="text-xs text-red-400">{error}</span>}
          </div>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-[1fr_320px]">
        <Card>
          <CardHeader>
            <CardTitle>Damage Leaderboard</CardTitle>
          </CardHeader>
          <CardContent>
            {info.leaderboard.length === 0 ? (
              <p className="text-xs text-[var(--foreground)]/60">
                No one has struck this boss yet. Be the first!
              </p>
            ) : (
              <ol className="space-y-1 text-xs">
                {info.leaderboard.slice(0, 20).map((entry, idx) => (
                  <LeaderboardRow
                    key={entry.character_id}
                    rank={idx + 1}
                    entry={entry}
                    isMe={entry.character_id === character.id}
                  />
                ))}
              </ol>
            )}
          </CardContent>
        </Card>

        <div className="space-y-3">
          {info.pending_rewards.length > 0 && (
            <RewardsInbox rewards={info.pending_rewards} onClaim={claim} />
          )}

          <Card>
            <CardHeader>
              <CardTitle>Rules</CardTitle>
            </CardHeader>
            <CardContent>
              <ul className="list-disc space-y-1 pl-4 text-xs text-[var(--foreground)]/70">
                <li>Bosses spawn every <strong>Monday</strong> and <strong>Thursday</strong> at 20:00 UTC.</li>
                <li>Each boss lives for 48 hours or until defeated.</li>
                <li>Up to <strong>3 attempts per day</strong> per hero.</li>
                <li>Single-attempt damage is capped at 7.5% of max HP — it takes a server.</li>
                <li>Top 10 contributors get the biggest rewards; everyone ≥1% share gets something.</li>
                <li>You never die on an attempt — you just walk away wounded.</li>
              </ul>
            </CardContent>
          </Card>
        </div>
      </div>

      {lastAttempt && (
        <Modal onClose={() => setLastAttempt(null)}>
          <AttemptSummary resp={lastAttempt} />
          <div className="mt-4 flex justify-end">
            <Button onClick={() => setLastAttempt(null)}>Close</Button>
          </div>
        </Modal>
      )}
    </div>
  );
}

function LeaderboardRow({
  rank,
  entry,
  isMe,
}: {
  rank: number;
  entry: BossLeaderboardEntry;
  isMe: boolean;
}) {
  const top = rank === 1;
  return (
    <li
      className={cn(
        'flex items-center justify-between gap-2 rounded border border-transparent px-2 py-1',
        isMe && 'border-[var(--accent-strong)]/60 bg-black/40',
      )}
    >
      <span className="flex items-center gap-2">
        <span
          className={cn(
            'inline-flex h-5 w-5 items-center justify-center rounded-sm font-pixel text-[10px]',
            top ? 'bg-amber-500 text-black' : 'bg-stone-800 text-stone-200',
          )}
        >
          {top ? <Crown className="h-3 w-3" /> : rank}
        </span>
        <span className={cn('truncate', isMe && 'text-[var(--accent-strong)]')}>
          {entry.character_name}
          <span className="ml-1 text-[10px] text-[var(--foreground)]/50">
            ({entry.vocation})
          </span>
        </span>
      </span>
      <span className="flex gap-2 tabular-nums">
        <span className="text-amber-300">{formatNumber(entry.total_damage)}</span>
        <span className="text-[var(--foreground)]/50">
          {(entry.share * 100).toFixed(1)}%
        </span>
      </span>
    </li>
  );
}

function Modal({
  children,
  onClose,
}: {
  children: React.ReactNode;
  onClose: () => void;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
      <div className="tibia-panel relative w-full max-w-xl p-4">
        <button
          onClick={onClose}
          className="absolute right-2 top-2 text-[var(--foreground)]/60 hover:text-[var(--foreground)]"
          aria-label="Close"
        >
          <X className="h-4 w-4" />
        </button>
        {children}
      </div>
    </div>
  );
}

function AttemptSummary({ resp }: { resp: AttackResp }) {
  const { attempt } = resp;
  return (
    <div>
      <div className="flex items-center gap-2">
        <Swords className="h-5 w-5 text-[var(--accent-strong)]" />
        <h2 className="font-pixel text-lg uppercase text-[var(--accent-strong)]">
          Attempt Report
        </h2>
      </div>
      <p className="mt-2 text-sm">
        You dealt{' '}
        <span className="font-semibold text-amber-300">
          {formatNumber(attempt.damageDealt)}
        </span>{' '}
        damage in {attempt.rounds} rounds.
      </p>
      <p className="mt-1 text-xs text-[var(--foreground)]/70">
        Boss HP: {formatNumber(resp.boss_hp_before)} → {formatNumber(resp.boss_hp_after)}
      </p>
      {resp.boss_defeated && (
        <p className="mt-2 text-sm text-emerald-300">
          <Trophy className="mr-1 inline h-4 w-4" /> Boss defeated by your server!
          Rewards have been distributed — check your inbox.
        </p>
      )}
      <div className="mt-3 max-h-64 overflow-y-auto rounded-md border border-[var(--panel-border)]/60 bg-black/60 p-2 font-mono text-[11px] leading-snug">
        {attempt.log.slice(-60).map((entry, i) => (
          <LogLine key={i} entry={entry} />
        ))}
      </div>
    </div>
  );
}

function LogLine({ entry }: { entry: BossLogEntry }) {
  return (
    <p
      className={cn(
        entry.kind === 'system' && 'text-[var(--accent-strong)]',
        entry.kind === 'damage_taken' && 'text-red-400',
        entry.kind === 'block' && 'text-sky-300',
        entry.kind === 'spell' && 'text-fuchsia-300',
        entry.kind === 'retreat' && 'text-amber-300',
      )}
    >
      <span className="text-[var(--foreground)]/40">[{String(entry.t).padStart(4, '0')}s]</span>{' '}
      {entry.message}
    </p>
  );
}

function RewardsInbox({
  rewards,
  onClaim,
}: {
  rewards: PendingReward[];
  onClaim: (id: string) => void;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Gift className="h-4 w-4 text-amber-400" />
          Raid Rewards ({rewards.length})
        </CardTitle>
      </CardHeader>
      <CardContent>
        <ul className="space-y-2 text-xs">
          {rewards.map((r) => (
            <li
              key={r.id}
              className="tibia-panel-inset flex items-center justify-between gap-2 p-2"
            >
              <div className="min-w-0 flex-1">
                <p className="font-pixel text-xs uppercase text-[var(--accent-strong)]">
                  {r.boss_name}{' '}
                  <span className="text-[var(--foreground)]/50">
                    · rank #{r.rank}
                  </span>
                </p>
                <p className="text-[10px] text-[var(--foreground)]/60">
                  Share {(r.damage_share * 100).toFixed(1)}% · {formatNumber(r.reward_xp)} XP ·{' '}
                  {formatNumber(r.reward_gold)} gold
                  {r.item_name && ` · ${r.item_name} ×${r.item_quantity}`}
                </p>
              </div>
              <Button size="sm" onClick={() => onClaim(r.id)}>
                Claim
              </Button>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
