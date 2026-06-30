'use client';

import { useCallback, useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Bar } from '@/components/ui/bar';
import { Button } from '@/components/ui/button';
import { formatNumber } from '@/lib/utils';
import { Sparkles, Sun, Trophy } from 'lucide-react';
import type { QuestWithProgress } from '@/lib/game/daily-quests';

interface QuestsResponse {
  date: string;
  quests: QuestWithProgress[];
  first_win: { already_claimed: boolean; xp: number; gold: number };
}

export function DailyQuestsPanel() {
  const [data, setData] = useState<QuestsResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const res = await fetch('/api/quests', { cache: 'no-store' });
      if (!res.ok) throw new Error('Failed to load quests');
      const json = (await res.json()) as QuestsResponse;
      setData(json);
      setError(null);
    } catch (err) {
      setError((err as Error).message);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/api/quests', { cache: 'no-store' });
        if (!res.ok) throw new Error('Failed to load quests');
        const json = (await res.json()) as QuestsResponse;
        if (!cancelled) {
          setData(json);
          setError(null);
        }
      } catch (err) {
        if (!cancelled) setError((err as Error).message);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const claim = useCallback(
    async (questId: string) => {
      setBusy(questId);
      try {
        const res = await fetch('/api/quests/claim', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ quest_id: questId }),
        });
        if (!res.ok) {
          const body = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(body.error ?? 'Claim failed');
        }
        await refresh();
      } catch (err) {
        setError((err as Error).message);
      } finally {
        setBusy(null);
      }
    },
    [refresh],
  );

  return (
    <Card className="order-last xl:col-span-3">
      <CardHeader className="flex flex-row items-center justify-between">
        <CardTitle className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-[var(--accent-strong)]" />
          Daily Quests
        </CardTitle>
        {data && (
          <span className="text-[10px] uppercase text-[var(--foreground)]/60">
            Resets {data.date} (UTC)
          </span>
        )}
      </CardHeader>
      <CardContent>
        {error && (
          <p className="mb-2 text-xs text-red-400">{error}</p>
        )}

        {data && (
          <div className="mb-3 tibia-panel-inset flex items-center justify-between gap-3 px-3 py-2 text-xs">
            <span className="flex items-center gap-2">
              <Sun className="h-4 w-4 text-amber-300" />
              First win of the day
            </span>
            {data.first_win.already_claimed ? (
              <span className="text-[var(--foreground)]/60">
                Already claimed today.
              </span>
            ) : (
              <span className="text-amber-300">
                Next victory: +{formatNumber(data.first_win.xp)} XP, +
                {formatNumber(data.first_win.gold)} gp
              </span>
            )}
          </div>
        )}

        {!data && !error && (
          <p className="text-xs text-[var(--foreground)]/60">Loading quests…</p>
        )}

        {data && data.quests.length === 0 && (
          <p className="text-xs text-[var(--foreground)]/60">
            No quests available right now — check back tomorrow.
          </p>
        )}

        <ul className="grid grid-cols-1 gap-2 md:grid-cols-2 xl:grid-cols-3">
          {data?.quests.map((q) => {
            return (
              <li
                key={q.quest.id}
                className="tibia-panel-inset flex flex-col gap-1 p-3 text-xs transition hover:border-[var(--accent-strong)]/40 hover:shadow-[0_0_18px_rgba(57,164,255,0.1)]"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-pixel text-[var(--accent-strong)] uppercase">
                    {q.quest.name}
                  </span>
                  {q.claimed && (
                    <span className="flex items-center gap-1 text-emerald-300">
                      <Trophy className="h-3 w-3" /> Claimed
                    </span>
                  )}
                </div>
                <p className="text-[var(--foreground)]/70">{q.quest.description}</p>
                <Bar
                  value={q.progress}
                  max={q.quest.target}
                  type="xp"
                  label={`${formatNumber(q.progress)} / ${formatNumber(q.quest.target)}`}
                />
                <div className="mt-1 flex items-center justify-between">
                  <span className="text-[var(--foreground)]/60">
                    Reward:{' '}
                    <span className="text-amber-300">
                      +{formatNumber(q.quest.reward_xp)} XP
                    </span>
                    {' · '}
                    <span className="text-[var(--accent-strong)]">
                      +{formatNumber(q.quest.reward_gold)} gp
                    </span>
                  </span>
                  <Button
                    size="sm"
                    disabled={!q.completed || q.claimed || busy === q.quest.id}
                    onClick={() => void claim(q.quest.id)}
                  >
                    {q.claimed
                      ? 'Done'
                      : q.completed
                        ? busy === q.quest.id
                          ? '…'
                          : 'Claim'
                        : 'In progress'}
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      </CardContent>
    </Card>
  );
}
