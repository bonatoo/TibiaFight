'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Bar } from '@/components/ui/bar';
import { cn, formatNumber } from '@/lib/utils';
import { Flame, Loader2, Skull, Sparkles, Sword, UtensilsCrossed, Zap } from 'lucide-react';
import type { CraftResult, RuneInfoPayload } from '@/lib/game/rune-service';
import type { RuneMakingSpell } from '@/lib/tibia/runes';
import { GLOBAL_RUNE_COOLDOWN_MS } from '@/lib/tibia/runes';

function RuneSpellIcon({ spell }: { spell: RuneMakingSpell }) {
  const id = spell.runeId;
  const className = 'h-5 w-5 shrink-0 text-[var(--accent-strong)]';
  if (id === 'ih_rune' || id === 'uh_rune') return <Sparkles className={className} />;
  if (id === 'sd_rune') return <Skull className={className} />;
  if (id === 'gfb_rune') return <Flame className={className} />;
  if (id === 'hmm_rune') return <Zap className={className} />;
  return <Sword className={className} />;
}

export function RunesClient({ initialInfo }: { initialInfo: RuneInfoPayload }) {
  const router = useRouter();
  const [info, setInfo] = useState<RuneInfoPayload>(initialInfo);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const res = await fetch('/api/runes/info', { cache: 'no-store' });
      const json = await res.json();
      if (!res.ok) return;
      setInfo(json as RuneInfoPayload);
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    const id = setInterval(() => void refresh(), 1500);
    return () => clearInterval(id);
  }, [refresh]);

  const craft = async (spellId: string, casts: number) => {
    setBusy(spellId);
    setError(null);
    setSuccess(null);
    try {
      const res = await fetch('/api/runes/make', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ spell_id: spellId, casts }),
      });
      const json = (await res.json()) as CraftResult & { error?: string; seconds_remaining?: number };
      if (!res.ok) {
        if (json.error === 'Rune on cooldown.' && json.seconds_remaining != null) {
          setError(`Rune on cooldown. Wait ${json.seconds_remaining}s.`);
        } else {
          setError(json.error ?? 'Craft failed');
        }
        return;
      }
      setSuccess(json.message ?? 'Craft complete.');
      setInfo((prev) => ({
        ...prev,
        mana_current: json.mana_current_after,
        cooldown_remaining_sec: json.cooldown_seconds,
      }));
      await refresh();
      router.refresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const eat = async (foodItemId: string) => {
    setBusy(`food:${foodItemId}`);
    setError(null);
    try {
      const res = await fetch('/api/runes/food', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ food_item_id: foodItemId }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError((json as { error?: string }).error ?? 'Could not eat.');
        return;
      }
      setInfo(json as RuneInfoPayload);
      router.refresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const cdMs = GLOBAL_RUNE_COOLDOWN_MS / 1000;

  return (
    <div className="space-y-4">
      <div className="tibia-panel-inset rounded border border-stone-800/80 bg-black/60 p-4">
        <h1 className="font-pixel text-lg uppercase tracking-wider text-[var(--accent-strong)]">
          Rune Workshop
        </h1>
        <p className="mt-2 text-[11px] leading-relaxed text-[var(--foreground)]/65">
          Classic 7.4: spend mana and blank runes to inscribe runes. Only Druids make healing runes.
          Global cooldown after each craft.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <div className="tibia-panel-inset rounded border border-stone-800/60 px-3 py-2 text-center">
          <p className="text-[9px] uppercase tracking-widest text-[var(--foreground)]/45">Mana</p>
          <p className="font-pixel text-sm tabular-nums text-[var(--accent)]">
            {formatNumber(info.mana_current)} / {formatNumber(info.mana_max)}
          </p>
        </div>
        <div className="tibia-panel-inset rounded border border-stone-800/60 px-3 py-2 text-center">
          <p className="text-[9px] uppercase tracking-widest text-[var(--foreground)]/45">Blank runes</p>
          <p className="font-pixel text-sm tabular-nums text-amber-300">{info.blank_runes}</p>
        </div>
        <div className="tibia-panel-inset rounded border border-stone-800/60 px-3 py-2 text-center">
          <p className="text-[9px] uppercase tracking-widest text-[var(--foreground)]/45">Food</p>
          <p className="font-pixel text-sm tabular-nums text-amber-100/90">{info.total_food}</p>
        </div>
        <div className="tibia-panel-inset rounded border border-stone-800/60 px-3 py-2 text-center">
          <p className="text-[9px] uppercase tracking-widest text-[var(--foreground)]/45">Craft CD</p>
          <p className="font-pixel text-sm tabular-nums text-[var(--foreground)]/80">{cdMs}s</p>
        </div>
      </div>

      {info.knight_no_craft && (
        <p className="rounded border border-stone-700/80 bg-stone-950/90 px-3 py-2 text-center text-xs text-amber-200/90">
          Knights cannot craft runes.
        </p>
      )}

      <Card className="border-stone-800/80 bg-black/40">
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">Mana</CardTitle>
        </CardHeader>
        <CardContent>
          <Bar
            value={info.mana_current}
            max={info.mana_max}
            type="mana"
            label={`${formatNumber(info.mana_current)} / ${formatNumber(info.mana_max)}`}
          />
          <p className="mt-1 text-[10px] text-[var(--foreground)]/50">magic level {info.magic_level}</p>
        </CardContent>
      </Card>

      <Card className="border-[var(--foreground)]/10 bg-black/30">
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">Craftable runes</CardTitle>
          {info.cooldown_remaining_sec > 0 && (
            <p className="text-xs text-amber-400/90">
              Wait {info.cooldown_remaining_sec}s before next craft
            </p>
          )}
        </CardHeader>
        <CardContent>
          {error && <p className="mb-2 text-xs text-red-400">{error}</p>}
          {success && <p className="mb-2 text-xs text-emerald-400">{success}</p>}
          <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] border-collapse text-left text-[11px]">
              <thead>
                <tr className="border-b border-[var(--foreground)]/15 text-[10px] uppercase tracking-wider text-[var(--foreground)]/50">
                  <th className="py-2 pr-2">Rune</th>
                  <th className="py-2 pr-2">Words</th>
                  <th className="py-2 pr-2">Mana</th>
                  <th className="py-2 pr-2">Blank</th>
                  <th className="py-2 pr-2">Out</th>
                  <th className="py-2 text-right">Craft</th>
                </tr>
              </thead>
              <tbody>
                {info.spells.map((row) => {
                  const { spell, can_cast, reason, max_casts } = row;
                  const onCd = info.cooldown_remaining_sec > 0;
                  const disabled = !can_cast || onCd || busy !== null;
                  return (
                    <tr
                      key={spell.id}
                      className={cn(
                        'border-b border-[var(--foreground)]/08',
                        !can_cast && 'opacity-55',
                      )}
                    >
                      <td className="py-2 pr-2">
                        <div className="flex items-center gap-2">
                          <RuneSpellIcon spell={spell} />
                          <span className="font-pixel text-[12px] uppercase text-[var(--accent)]">
                            {spell.runeName}
                          </span>
                        </div>
                      </td>
                      <td className="max-w-[120px] pr-2 font-mono text-[10px] text-[var(--foreground)]/65">
                        {spell.incantation}
                      </td>
                      <td className="pr-2 tabular-nums text-amber-100/90">{spell.manaCost}</td>
                      <td className="pr-2 tabular-nums">{spell.blankRunes}</td>
                      <td className="pr-2 tabular-nums text-amber-300/90">{spell.runesProduced}×</td>
                      <td className="py-2 text-right">
                        <div className="flex flex-wrap justify-end gap-1">
                          <Button
                            size="sm"
                            className="h-8 min-w-[64px]"
                            disabled={disabled || busy === spell.id}
                            onClick={() => void craft(spell.id, 1)}
                          >
                            {busy === spell.id ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : (
                              'Craft'
                            )}
                          </Button>
                          {max_casts > 1 && (
                            <Button
                              size="sm"
                              variant="ghost"
                              className="h-8"
                              disabled={disabled || busy === spell.id}
                              onClick={() => void craft(spell.id, Math.min(max_casts, 10))}
                            >
                              ×{Math.min(max_casts, 10)}
                            </Button>
                          )}
                        </div>
                        {!can_cast && reason && (
                          <p className="mt-1 text-[10px] text-red-400/90">{reason}</p>
                        )}
                        {onCd && can_cast && (
                          <p className="mt-1 text-[10px] text-amber-500/90">On cooldown</p>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      <Card className="border-stone-800/80 bg-stone-950/50">
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center gap-2 text-sm">
            <UtensilsCrossed className="h-4 w-4 text-amber-500/90" />
            Food (mana / sec)
          </CardTitle>
        </CardHeader>
        <CardContent>
          {info.food_buff && (
            <p className="mb-2 text-xs text-emerald-300/90">
              +{info.food_buff.mp_per_sec} MP/s — {info.food_buff.remaining_sec}s left
            </p>
          )}
          {info.food_inventory.length === 0 ? (
            <p className="text-xs text-[var(--foreground)]/55">
              No food. Buy food in the Food Shop.
            </p>
          ) : (
            <ul className="flex flex-wrap gap-2">
              {info.food_inventory.map((f) => (
                <li key={f.item_id}>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-8 gap-1 border border-[var(--foreground)]/15 bg-black/30 text-[11px]"
                    disabled={busy !== null}
                    onClick={() => void eat(f.item_id)}
                  >
                    {busy === `food:${f.item_id}` && (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    )}
                    Eat {f.name} ({f.quantity})
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      {info.filled_runes.length > 0 && (
        <Card className="border-[var(--foreground)]/10 bg-black/25">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">Filled runes</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="space-y-1 text-[11px]">
              {info.filled_runes.map((r) => (
                <li key={r.item_id} className="flex justify-between gap-2">
                  <span>{r.name}</span>
                  <span className="tabular-nums text-[var(--accent)]">×{r.quantity}</span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
