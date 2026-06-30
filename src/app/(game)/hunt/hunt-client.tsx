'use client';

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
} from 'react';
import { useRouter } from 'next/navigation';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Bar } from '@/components/ui/bar';
import { VocationSprite } from '@/components/vocation-sprite';
import { ItemSprite } from '@/components/game/equipment-panel';
import {
  Building2,
  Castle,
  Coins,
  Crown,
  Globe,
  Landmark,
  Leaf,
  Skull,
  Sparkles,
  Sword,
  Trees,
  X,
  type LucideIcon,
} from 'lucide-react';
import { cn, formatNumber } from '@/lib/utils';
import type { CharacterRow, ItemRow } from '@/lib/game/character-service';
import { getDisplayName, type ItemRarityData } from '@/lib/game/item-rarity';
import type { HuntingPlaceRow } from '@/lib/game/hunting-service';
import {
  groupHuntingPlacesByCity,
  HUNTING_MAIN_TAB_ORDER,
  HUNTING_TAB_LABELS,
  type HuntingCityId,
} from '@/lib/game/hunting-cities';
import type { HuntDeathSkillChange } from '@/lib/tibia/hunt-death-penalty';
import {
  estimateHuntRates,
  type HuntCharacterSnapshot,
  type HuntLogEntry,
  type HuntPlaceSnapshot,
  type HuntSessionResult,
} from '@/lib/tibia/hunting-simulator';
import type { Vocation } from '@/lib/tibia/vocations';
import { VOCATIONS } from '@/lib/tibia/vocations';

const ANIMATION_MS = 7000;

const DURATION_OPTIONS = [15, 30, 60, 120] as const;

export interface HuntStartResponse {
  place: HuntingPlaceRow;
  result: HuntSessionResult;
  lootDetails: { item: ItemRow; quantity: number; rarity: ItemRarityData | null }[];
  rewards: {
    xp_gained: number;
    xp_lost: number;
    gold_gained: number;
    new_level: number;
    new_experience: number;
    leveled_up: boolean;
    leveled_down: boolean;
    died: boolean;
    skills_after: Record<string, number>;
    skill_tries_after: Record<string, number>;
    death_skill_changes: HuntDeathSkillChange[];
    quest_progress: { questId: string; delta: number }[];
    death_backpack_lost: boolean;
    death_amulet_of_loss_protect: boolean;
  };
  session_id: string | null;
}

const CITY_ICONS: Record<HuntingCityId, LucideIcon> = {
  carlin: Building2,
  thais: Landmark,
  venore: Trees,
  abd: Leaf,
  edron: Castle,
  darashia: Landmark,
  other: Globe,
};

function placeRowToSnapshot(row: HuntingPlaceRow): HuntPlaceSnapshot {
  return {
    id: row.id,
    name: row.name,
    recommendedMinLevel: row.recommended_min_level,
    recommendedMaxLevel: row.recommended_max_level,
    recommendedVocations: parseRecommendedVocations(row.recommended_vocations),
    baseExpPerHour: row.base_exp_per_hour,
    dangerLevel: row.danger_level,
    lootGoldMin: row.loot_gold_min,
    lootGoldMax: row.loot_gold_max,
    monsters: [],
    loot: {},
  };
}

function parseRecommendedVocations(raw: string | null): Vocation[] | null {
  if (!raw || !raw.trim()) return null;
  const parts = raw
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  const out: Vocation[] = [];
  for (const p of parts) {
    if (p === 'knight' || p === 'paladin' || p === 'sorcerer' || p === 'druid') {
      out.push(p);
    }
  }
  return out.length ? out : null;
}

function DangerMeter({ level }: { level: number }) {
  const n = Math.max(1, Math.min(5, Math.round(level)));
  return (
    <div className="flex items-center gap-0.5" title={`Danger ${n}/5`}>
      {Array.from({ length: 5 }, (_, i) => (
        <span
          key={i}
          className={cn(
            'h-2 w-2 rounded-sm border border-[var(--panel-border)]',
            i < n ? 'bg-rose-500/90' : 'bg-[var(--foreground)]/15',
          )}
        />
      ))}
    </div>
  );
}

function Modal({
  open,
  onClose,
  title,
  children,
  wide,
}: {
  open: boolean;
  onClose: () => void;
  title?: string;
  children: React.ReactNode;
  wide?: boolean;
}) {
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={cn(
          'tibia-panel max-h-[90vh] w-full max-w-md overflow-y-auto p-4 shadow-xl',
          wide && 'max-w-3xl',
        )}
        role="dialog"
        aria-modal="true"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-center justify-between gap-2">
          {title ? (
            <h2 className="font-pixel text-sm uppercase tracking-wide text-[var(--accent-strong)]">
              {title}
            </h2>
          ) : (
            <span />
          )}
          <button
            type="button"
            className="rounded p-1 text-[var(--foreground)]/60 hover:bg-[var(--panel-border)]/40 hover:text-[var(--foreground)]"
            onClick={onClose}
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

function HuntLogLine({ entry }: { entry: HuntLogEntry }) {
  const color =
    entry.kind === 'death'
      ? 'text-red-400'
      : entry.kind === 'kill'
        ? 'text-emerald-300/90'
        : entry.kind === 'loot'
          ? 'text-amber-200/90'
          : entry.kind === 'lootbag'
            ? 'text-yellow-200'
          : entry.kind === 'damage_taken'
            ? 'text-rose-300/90'
            : entry.kind === 'spell'
              ? 'text-sky-300/90'
              : entry.kind === 'potion' || entry.kind === 'block'
                ? 'text-cyan-200/80'
                : entry.kind === 'combat'
                  ? 'text-[var(--foreground)]/85'
                  : 'text-[var(--foreground)]/60';

  return (
    <p className={cn('font-mono text-[10px] leading-snug', color)}>
      <span className="text-[var(--foreground)]/40">[{entry.t}s]</span> {entry.message}
    </p>
  );
}

function HuntOverlay({
  response,
  startedAt,
  onComplete,
}: {
  response: HuntStartResponse;
  startedAt: number;
  onComplete: () => void;
}) {
  const [elapsedMs, setElapsedMs] = useState(0);
  const doneRef = useRef(false);
  const onCompleteRef = useRef(onComplete);

  useEffect(() => {
    onCompleteRef.current = onComplete;
  }, [onComplete]);

  useEffect(() => {
    doneRef.current = false;
    let frame: number;
    const loop = () => {
      const elapsed = Date.now() - startedAt;
      setElapsedMs(Math.min(ANIMATION_MS, elapsed));
      if (elapsed >= ANIMATION_MS) {
        if (!doneRef.current) {
          doneRef.current = true;
          onCompleteRef.current();
        }
        return;
      }
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  }, [startedAt]);

  const elapsed = elapsedMs;
  const progressRatio = elapsed / ANIMATION_MS;
  const totalSec = Math.max(1, response.result.totalSeconds);
  const visibleLog = response.result.log.filter((e) => e.t <= progressRatio * totalSec);

  return (
    <div className="fixed inset-0 z-[60] flex flex-col bg-black/85 p-4 backdrop-blur-sm">
      <div className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <p className="font-pixel text-xs uppercase text-[var(--accent)]">
            Hunt in progress — {response.place.name}
          </p>
          <Skull className="h-4 w-4 text-[var(--foreground)]/40" />
        </div>
        <Bar
          value={elapsed}
          max={ANIMATION_MS}
          type="xp"
          label={`${Math.min(100, Math.floor(progressRatio * 100))}%`}
        />
        <Card className="min-h-0 flex-1 border-[var(--panel-border)] bg-[var(--background)]/95">
          <CardHeader className="py-2">
            <CardTitle className="text-xs font-normal text-[var(--foreground)]/70">
              Session log
            </CardTitle>
          </CardHeader>
          <CardContent className="max-h-[min(55vh,480px)] space-y-0.5 overflow-y-auto pr-1">
            {visibleLog.length === 0 ? (
              <p className="text-xs text-[var(--foreground)]/50">Preparing hunt…</p>
            ) : (
              visibleLog.map((e, i) => <HuntLogLine key={`${e.t}-${i}`} entry={e} />)
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function ResultPanel({
  response,
  onDismiss,
}: {
  response: HuntStartResponse;
  onDismiss: () => void;
}) {
  const { rewards, result, lootDetails, place } = response;
  const died = rewards.died;

  return (
    <Card className="border-[var(--panel-border)]">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          {died ? (
            <>
              <Skull className="h-5 w-5 text-red-400" />
              <span>Fallen at {place.name}</span>
            </>
          ) : (
            <>
              <Sparkles className="h-5 w-5 text-amber-300" />
              <span>Hunt complete</span>
            </>
          )}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        {!died && (
          <div className="flex flex-wrap gap-3 text-xs">
            <span className="text-emerald-300">
              +{formatNumber(rewards.xp_gained)} XP
            </span>
            {rewards.xp_lost > 0 && (
              <span className="text-rose-300">−{formatNumber(rewards.xp_lost)} XP (penalties)</span>
            )}
            <span className="flex items-center gap-1 text-amber-200">
              <Coins className="h-3.5 w-3.5" /> +{formatNumber(rewards.gold_gained)} gold
            </span>
            <span>
              Monsters slain:{' '}
              <span className="font-semibold">{formatNumber(result.monstersKilled)}</span>
            </span>
          </div>
        )}

        {(result.potionsConsumed.health > 0 ||
          result.potionsConsumed.strongHealth > 0 ||
          result.potionsConsumed.mana > 0 ||
          result.potionsRemaining.health > 0 ||
          result.potionsRemaining.strongHealth > 0 ||
          result.potionsRemaining.mana > 0) && (
          <div className="tibia-panel-inset space-y-1 border border-[var(--panel-border)]/60 p-2 text-xs text-[var(--foreground)]/80">
            <p className="font-pixel text-[10px] uppercase tracking-wide text-[var(--accent-strong)]">
              Backpack potions
            </p>
            <p>
              Used: {formatNumber(result.potionsConsumed.health)} small health,{' '}
              {formatNumber(result.potionsConsumed.strongHealth)} strong
              {result.potionsConsumed.mana > 0 && (
                <span className="text-sky-200/90">
                  {' '}
                  · {formatNumber(result.potionsConsumed.mana)} mana
                </span>
              )}
            </p>
            <p>
              Remaining: {formatNumber(result.potionsRemaining.health)} small,{' '}
              {formatNumber(result.potionsRemaining.strongHealth)} strong
              {result.potionsRemaining.mana > 0 && (
                <span>
                  , {formatNumber(result.potionsRemaining.mana)} mana
                </span>
              )}
            </p>
          </div>
        )}

        {!died && result.lootbag?.enabled && (
          <div
            className={cn(
              'tibia-panel-inset border p-3 text-xs',
              result.lootbag.success ? 'border-amber-300/45 text-amber-100' : 'border-rose-400/35 text-rose-100',
            )}
          >
            <p className="mb-1 font-pixel text-[10px] uppercase tracking-wide text-[var(--accent-strong)]">
              Lootbag
            </p>
            <p>{result.lootbag.message}</p>
          </div>
        )}

        {died && (
          <div className="space-y-2 text-xs text-[var(--foreground)]/80">
            <p className="text-red-300/90">
              You died. Session experience and loot were lost; temple penalty applied.
            </p>
            {rewards.death_amulet_of_loss_protect ? (
              <p className="rounded border border-sky-500/40 bg-sky-950/35 px-2 py-1.5 text-sky-100">
                Your equipped Amulet of Loss protected your backpack — nothing in your bag was lost — but that
                worn copy was destroyed.
              </p>
            ) : rewards.death_backpack_lost ? (
              <p className="rounded border border-rose-500/35 bg-rose-950/25 px-2 py-1.5 text-rose-100">
                Everything you carried in your backpack was lost at the temple.
              </p>
            ) : null}
            <p>
              XP after penalty:{' '}
              <span className="font-semibold">{formatNumber(rewards.new_experience)}</span>
              {rewards.leveled_down && (
                <span className="ml-2 text-rose-300">Level dropped to {rewards.new_level}</span>
              )}
            </p>
            {rewards.death_skill_changes.length > 0 && (
              <ul className="list-inside list-disc space-y-0.5 text-[11px]">
                {rewards.death_skill_changes.map((c) => (
                  <li key={c.skill}>
                    {c.skill}: {c.levelBefore} → {c.levelAfter}
                    {c.levelsLost > 0 ? ` (−${c.levelsLost} lvl)` : ''}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {rewards.leveled_up && !died && (
          <p className="text-xs font-semibold uppercase tracking-wide text-emerald-300">
            Level up! Now level {rewards.new_level}
          </p>
        )}

        {!died && lootDetails.length > 0 && (
          <div>
            <p className="mb-1 text-[10px] uppercase tracking-wider text-[var(--foreground)]/50">
              Loot
            </p>
            <ul className="max-h-36 space-y-0.5 overflow-y-auto text-xs">
              {lootDetails.map((row, index) => (
                <li key={`${row.item.id}-${row.rarity?.tier ?? 'normal'}-${index}`} className="flex items-center gap-2">
                  <ItemSprite item={row.item} rarity={row.rarity} quantity={row.quantity} size="sm" />
                  <span>
                    {getDisplayName(row.item, row.rarity)} × {formatNumber(row.quantity)}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="flex justify-end pt-1">
          <Button type="button" variant="ghost" onClick={onDismiss}>
            Continue
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

function HuntingPlaceCard({
  place,
  character,
  huntCharacter,
  premiumActive,
  onHunt,
}: {
  place: HuntingPlaceRow;
  character: CharacterRow;
  huntCharacter: HuntCharacterSnapshot;
  premiumActive: boolean;
  onHunt: (p: HuntingPlaceRow) => void;
}) {
  const vocation = character.vocation as Vocation;
  const snap = useMemo(() => placeRowToSnapshot(place), [place]);
  const rates = useMemo(() => estimateHuntRates(snap, huntCharacter), [snap, huntCharacter]);
  const vocFilter = parseRecommendedVocations(place.recommended_vocations);

  return (
    <Card
      className={cn(
        'flex flex-col border-[var(--panel-border)] transition hover:border-[var(--accent)]/50',
        place.background_class ?? '',
      )}
    >
      <CardHeader className="space-y-1 pb-2">
        <div className="flex items-start justify-between gap-2">
          <CardTitle className="flex flex-wrap items-center gap-1 font-pixel text-sm leading-tight text-[var(--accent-strong)]">
            {place.name}
            {place.requires_premium ? (
              <span
                className="inline-flex items-center gap-0.5 rounded border border-amber-500/50 bg-amber-950/40 px-1 py-0.5 text-[9px] font-normal uppercase tracking-wide text-amber-200"
                title="Premium Account required — VIP hunting hub (Edron / Darashia)."
              >
                <Crown className="h-3 w-3 text-[#FFD700]" />
                Premium
              </span>
            ) : null}
          </CardTitle>
          <DangerMeter level={place.danger_level} />
        </div>
        <p className="text-[11px] leading-snug text-[var(--foreground)]/70">{place.description}</p>
      </CardHeader>
      <CardContent className="mt-auto flex flex-1 flex-col gap-2 pt-0">
        <p className="text-[10px] uppercase tracking-wide text-[var(--foreground)]/50">
          Recommended level {place.recommended_min_level}–{place.recommended_max_level}
        </p>

        <div className="flex flex-wrap gap-1">
          {(vocFilter ?? (['knight', 'paladin', 'sorcerer', 'druid'] as const)).map((v) => (
            <span
              key={v}
              className={cn(
                'inline-flex items-center gap-1 rounded border border-[var(--panel-border)] px-1.5 py-0.5 text-[10px]',
                v === vocation ? 'border-emerald-600/60 bg-emerald-950/30' : 'bg-[var(--background)]/60',
              )}
              title={VOCATIONS[v].name}
            >
              <VocationSprite vocation={v} size={14} />
              <span className="hidden sm:inline">{VOCATIONS[v].name}</span>
            </span>
          ))}
        </div>

        <div className="grid grid-cols-2 gap-2 text-[11px]">
          <div>
            <p className="text-[var(--foreground)]/45">Base exp/h</p>
            <p className="font-semibold text-[var(--foreground)]/90">
              {formatNumber(place.base_exp_per_hour)}
            </p>
          </div>
          <div>
            <p className="text-[var(--foreground)]/45">Your exp/h</p>
            <p className="font-semibold text-emerald-200/90">{formatNumber(rates.expPerHour)}</p>
          </div>
          <div className="col-span-2 flex items-center gap-1.5">
            <Coins className="h-3.5 w-3.5 text-amber-300/80" />
            <span className="text-[var(--foreground)]/45">Profit (est.)</span>
            <span className="font-semibold text-amber-200/90">{formatNumber(rates.goldPerHour)} gold/h</span>
          </div>
          <div className="col-span-2 text-[10px] text-[var(--foreground)]/45">
            Dynamic: level {Math.round(rates.levelFactor * 100)}%, skill {Math.round(rates.skillFactor * 100)}%, gear{' '}
            {Math.round(rates.gearFactor * 100)}%, survival {Math.round(rates.survivalFactor * 100)}%
          </div>
        </div>

        <Button
          className="mt-1 w-full"
          type="button"
          disabled={place.requires_premium === true && !premiumActive}
          title={
            place.requires_premium === true && !premiumActive
              ? 'Premium Account required to hunt here.'
              : undefined
          }
          onClick={() => onHunt(place)}
        >
          <Sword className="mr-2 h-4 w-4" />
          Hunt here
        </Button>
      </CardContent>
    </Card>
  );
}

export function HuntClient({
  character,
  huntCharacter,
  places,
  premiumActive,
}: {
  character: CharacterRow;
  huntCharacter: HuntCharacterSnapshot;
  places: HuntingPlaceRow[];
  premiumActive: boolean;
}) {
  const router = useRouter();
  /** Default: Carlin (classic starter region). Falls back if that bucket is empty. */
  const [selectedCity, setSelectedCity] = useState<HuntingCityId>('carlin');
  const [durationPlace, setDurationPlace] = useState<HuntingPlaceRow | null>(null);
  const [durationChoice, setDurationChoice] = useState<(typeof DURATION_OPTIONS)[number]>(60);
  const [lootbagEnabled, setLootbagEnabled] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const [overlay, setOverlay] = useState<{ resp: HuntStartResponse; startedAt: number } | null>(
    null,
  );
  const [finishedHunt, setFinishedHunt] = useState<HuntStartResponse | null>(null);

  const byCity = useMemo(() => groupHuntingPlacesByCity(places), [places]);

  const tabIds = useMemo(() => {
    const main = [...HUNTING_MAIN_TAB_ORDER];
    if ((byCity.get('other')?.length ?? 0) > 0) main.push('other');
    return main.filter((id) => (byCity.get(id)?.length ?? 0) > 0);
  }, [byCity]);

  const activeCity = tabIds.includes(selectedCity) ? selectedCity : (tabIds[0] ?? selectedCity);

  const visiblePlaces = useMemo(
    () => byCity.get(activeCity) ?? [],
    [byCity, activeCity],
  );

  const durationRates = useMemo(() => {
    if (!durationPlace) return null;
    return estimateHuntRates(placeRowToSnapshot(durationPlace), huntCharacter);
  }, [durationPlace, huntCharacter]);

  const startHunt = useCallback(() => {
    if (!durationPlace) return;
    setError(null);
    startTransition(async () => {
      try {
        const res = await fetch('/api/hunt/start', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            place_id: durationPlace.id,
            duration_minutes: durationChoice,
            lootbag_enabled: lootbagEnabled,
          }),
        });
        const json = (await res.json()) as HuntStartResponse | { error: string };
        if (!res.ok) {
          setError((json as { error: string }).error ?? 'Hunt failed');
          return;
        }
        setFinishedHunt(null);
        setDurationPlace(null);
        setOverlay({ resp: json as HuntStartResponse, startedAt: Date.now() });
      } catch (e) {
        setError((e as Error).message);
      }
    });
  }, [durationPlace, durationChoice, lootbagEnabled]);

  return (
    <div className="space-y-4">
      {overlay && (
        <HuntOverlay
          response={overlay.resp}
          startedAt={overlay.startedAt}
          onComplete={() => {
            setFinishedHunt(overlay.resp);
            setOverlay(null);
            router.refresh();
          }}
        />
      )}

      {finishedHunt && !overlay && (
        <ResultPanel response={finishedHunt} onDismiss={() => setFinishedHunt(null)} />
      )}

      <Modal
        open={durationPlace !== null}
        onClose={() => !isPending && setDurationPlace(null)}
        title="Hunt duration"
      >
        {durationPlace && (
          <div className="space-y-4">
            <p className="text-xs text-[var(--foreground)]/75">{durationPlace.name}</p>
            {durationRates && (
              <div className="tibia-panel-inset grid grid-cols-2 gap-2 p-3 text-xs">
                <div>
                  <p className="text-[var(--foreground)]/45">Your pace</p>
                  <p className="font-semibold text-emerald-200">
                    {formatNumber(durationRates.expPerHour)} XP/h
                  </p>
                </div>
                <div>
                  <p className="text-[var(--foreground)]/45">Profit</p>
                  <p className="font-semibold text-amber-200">
                    {formatNumber(durationRates.goldPerHour)} gp/h
                  </p>
                </div>
                <div>
                  <p className="text-[var(--foreground)]/45">Session XP</p>
                  <p>{formatNumber(Math.floor((durationRates.expPerHour * durationChoice) / 60))}</p>
                </div>
                <div>
                  <p className="text-[var(--foreground)]/45">Session profit</p>
                  <p>{formatNumber(Math.floor((durationRates.goldPerHour * durationChoice) / 60))} gp</p>
                </div>
              </div>
            )}
            <div className="grid grid-cols-2 gap-2">
              {DURATION_OPTIONS.map((m) => (
                <button
                  key={m}
                  type="button"
                  className={cn(
                    'rounded border px-2 py-2 text-xs font-semibold uppercase tracking-wide transition',
                    durationChoice === m
                      ? 'border-[var(--accent)] bg-[var(--accent)]/20 text-[var(--accent-strong)]'
                      : 'border-[var(--panel-border)] hover:bg-[var(--panel-border)]/30',
                  )}
                  onClick={() => setDurationChoice(m)}
                >
                  {m} min
                </button>
              ))}
            </div>
            <div className="tibia-panel-inset space-y-2 p-3 text-xs">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="font-pixel text-[10px] uppercase tracking-wide text-[var(--accent-strong)]">
                    Prepare Lootbag?
                  </p>
                  <p className="mt-1 text-[var(--foreground)]/65">
                    30% chance to deliver it to depot for bonus gold. Gold drops are slightly better during the hunt.
                  </p>
                </div>
                <button
                  type="button"
                  className={cn(
                    'rounded border px-3 py-1 text-[10px] font-semibold uppercase tracking-wide transition',
                    lootbagEnabled
                      ? 'border-amber-300/60 bg-amber-400/15 text-amber-100'
                      : 'border-[var(--panel-border)] text-[var(--foreground)]/70 hover:bg-[var(--panel-border)]/30',
                  )}
                  onClick={() => setLootbagEnabled((v) => !v)}
                >
                  {lootbagEnabled ? 'Yes' : 'No'}
                </button>
              </div>
            </div>
            {error && <p className="text-xs text-red-400">{error}</p>}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" disabled={isPending} onClick={() => setDurationPlace(null)}>
                Cancel
              </Button>
              <Button type="button" disabled={isPending} onClick={() => void startHunt()}>
                {isPending ? 'Starting…' : 'Start hunt'}
              </Button>
            </div>
          </div>
        )}
      </Modal>

      <div className="space-y-4">
        <p className="text-[10px] leading-relaxed text-[var(--foreground)]/55">
          Only your backpack is used in hunts; items you leave in the depot stay safe.
        </p>
        <div
          role="tablist"
          aria-label="Hunting regions"
          className="flex flex-wrap gap-1.5 sm:flex-nowrap sm:gap-2 sm:overflow-x-auto sm:pb-1"
        >
          {tabIds.map((cityId) => {
            const list = byCity.get(cityId) ?? [];
            const Icon = CITY_ICONS[cityId];
            const active = activeCity === cityId;
            return (
              <button
                key={cityId}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setSelectedCity(cityId)}
                className={cn(
                  'inline-flex min-h-[40px] min-w-0 flex-1 items-center justify-center gap-1.5 rounded-lg border px-2.5 py-2 text-left text-[11px] font-semibold uppercase tracking-wide transition sm:min-w-[7.5rem] sm:flex-initial sm:px-3 sm:text-xs',
                  active
                    ? 'border-[var(--accent)] bg-[var(--accent)]/20 text-[var(--accent-strong)] shadow-sm ring-1 ring-[var(--accent)]/30'
                    : 'border-[var(--panel-border)]/70 bg-[var(--panel)]/50 text-[var(--foreground)]/75 hover:border-[var(--panel-border)] hover:bg-[var(--panel-border)]/20',
                )}
              >
                <Icon className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" aria-hidden />
                <span className="truncate">{HUNTING_TAB_LABELS[cityId]}</span>
                <span
                  className={cn(
                    'shrink-0 rounded px-1 py-0.5 text-[10px] font-normal tabular-nums',
                    active ? 'bg-[var(--background)]/30' : 'bg-[var(--foreground)]/10',
                  )}
                >
                  {list.length}
                </span>
              </button>
            );
          })}
        </div>

        <div role="tabpanel" className="min-h-[120px]">
          {visiblePlaces.length === 0 ? (
            <p className="text-center text-sm text-[var(--foreground)]/55">
              No hunting places in this region.
            </p>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {visiblePlaces.map((p) => (
                <HuntingPlaceCard
                  key={p.id}
                  place={p}
                  character={character}
                  huntCharacter={huntCharacter}
                  premiumActive={premiumActive}
                  onHunt={(pl) => {
                    setError(null);
                    setDurationPlace(pl);
                    setDurationChoice(60);
                    setLootbagEnabled(false);
                  }}
                />
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
