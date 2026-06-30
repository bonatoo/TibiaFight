'use client';

import { useEffect, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Bar } from '@/components/ui/bar';
import {
  Dumbbell,
  Sparkles,
  Sword,
  Target,
  TimerReset,
  X,
} from 'lucide-react';
import { formatNumber, cn } from '@/lib/utils';
import type { CharacterRow } from '@/lib/game/character-service';
import type { TrainingInfo } from '@/lib/game/training-service';
import type {
  TrainingLogEntry,
  TrainingSessionResult,
} from '@/lib/tibia/training-simulator';
import type { TrainableSkill } from '@/lib/tibia/formulas';

interface TrainStartResponse {
  result: TrainingSessionResult;
  session_id: string | null;
  end_skill: number;
  next_progress_pct: number;
}

interface Props {
  character: CharacterRow;
  info: TrainingInfo;
}

const DURATIONS: { value: 15 | 30 | 60 | 120 | 240; label: string }[] = [
  { value: 15, label: '15 min' },
  { value: 30, label: '30 min' },
  { value: 60, label: '1 h' },
  { value: 120, label: '2 h' },
  { value: 240, label: '4 h' },
];

const ANIMATION_MS = 5000;

function TrainingIcon({ skill, size = 64 }: { skill: TrainableSkill; size?: number }) {
  const style = { width: size, height: size } as const;
  if (skill === 'distance') {
    return (
      <div
        style={style}
        className="flex items-center justify-center rounded-md border border-[var(--panel-border)] bg-emerald-950/40"
        title="Archery target"
      >
        <Target className="h-8 w-8 text-emerald-300" />
      </div>
    );
  }
  if (skill === 'magic') {
    return (
      <div
        style={style}
        className="flex items-center justify-center rounded-md border border-[var(--panel-border)] bg-sky-950/40"
        title="Arcane orb"
      >
        <Sparkles className="h-8 w-8 text-sky-300" />
      </div>
    );
  }
  return (
    <div
      style={style}
      className="flex items-center justify-center rounded-md border border-[var(--panel-border)] bg-amber-950/40"
      title="Training dummy"
    >
      <Dumbbell className="h-8 w-8 text-amber-300" />
    </div>
  );
}

export function TrainClient({ character: _character, info }: Props) {
  void _character;
  const router = useRouter();
  const [duration, setDuration] = useState<15 | 30 | 60 | 120 | 240>(30);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [running, setRunning] = useState<TrainStartResponse | null>(null);
  const [finished, setFinished] = useState<TrainStartResponse | null>(null);
  const [, startTransition] = useTransition();

  async function startTraining() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/train/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ duration_minutes: duration }),
      });
      const json = (await res.json()) as TrainStartResponse | { error: string };
      if (!res.ok) {
        setError((json as { error: string }).error ?? 'Training failed');
        setBusy(false);
        return;
      }
      setRunning(json as TrainStartResponse);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function onAnimationDone() {
    if (running) {
      setFinished(running);
      setRunning(null);
      startTransition(() => router.refresh());
    }
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Dumbbell className="h-4 w-4 text-[var(--accent-strong)]" />
            Training Grounds
          </CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-xs text-[var(--foreground)]/70">
            Train your vocation&apos;s primary skill on safe targets. You earn no XP,
            gold, or loot — only slow, steady skill tries. Max 4 hours per session.
          </p>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-[280px_1fr]">
        {/* Primary skill panel */}
        <Card>
          <CardHeader>
            <CardTitle>Primary Skill</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex items-center gap-3">
              <TrainingIcon skill={info.active_skill} />
              <div className="min-w-0 flex-1">
                <p className="font-pixel text-sm uppercase text-[var(--accent-strong)] truncate">
                  {info.skill_label}
                </p>
                <p className="text-xs text-[var(--foreground)]/70">
                  Level{' '}
                  <span className="font-semibold text-[var(--foreground)]">
                    {info.current_skill}
                  </span>{' '}
                  · {info.progress_pct}% to {info.current_skill + 1}
                </p>
              </div>
            </div>
            <div className="mt-3">
              <Bar
                value={info.current_tries}
                max={info.tries_needed}
                type="skill"
                label={`${formatNumber(info.current_tries)} / ${formatNumber(info.tries_needed)}`}
              />
            </div>

            <div className="mt-4 space-y-2">
              <p className="text-[10px] uppercase tracking-wider text-[var(--foreground)]/55">
                Session length
              </p>
              <div className="flex flex-wrap gap-1">
                {DURATIONS.map((d) => (
                  <Button
                    key={d.value}
                    size="sm"
                    variant={duration === d.value ? 'primary' : 'ghost'}
                    onClick={() => setDuration(d.value)}
                  >
                    {d.label}
                  </Button>
                ))}
              </div>
              {error && <p className="text-xs text-red-400">{error}</p>}
              <Button
                className="w-full"
                onClick={() => void startTraining()}
                disabled={busy}
              >
                <Sword className="h-4 w-4" />
                Train {info.skill_label}
              </Button>
            </div>
          </CardContent>
        </Card>

        {/* Secondary skills panel */}
        <Card>
          <CardHeader>
            <CardTitle>Other Skills</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="mb-2 text-xs text-[var(--foreground)]/60">
              Weapon skills advance from hunts/arena or the training dummy.
              Shielding — trained simultaneously with weapon skills (axe, sword,
              club, distance).
            </p>
            <ul className="grid grid-cols-1 gap-2 md:grid-cols-2">
              {info.other_skills.map((s) => (
                <li
                  key={s.key}
                  className="tibia-panel-inset flex flex-col gap-1 p-2 text-xs"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[var(--foreground)]">{s.label}</span>
                    <span className="text-[var(--accent-strong)]">{s.level}</span>
                  </div>
                  <Bar
                    value={s.tries}
                    max={s.needed}
                    type="skill"
                    label={`${s.progress_pct}%`}
                  />
                  {s.key === 'shielding' ? (
                    <p className="text-[10px] text-[var(--foreground)]/50">
                      Trains in parallel with axe / sword / club / distance.
                    </p>
                  ) : null}
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      </div>

      {running && (
        <TrainingOverlay info={info} response={running} onDone={onAnimationDone} />
      )}

      {finished && (
        <Modal onClose={() => setFinished(null)}>
          <SummaryPanel info={info} resp={finished} duration={duration} />
          <div className="mt-4 flex justify-end">
            <Button onClick={() => setFinished(null)}>Close</Button>
          </div>
        </Modal>
      )}
    </div>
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
      <div className="tibia-panel relative w-full max-w-md p-4">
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

function TrainingOverlay({
  info,
  response,
  onDone,
}: {
  info: TrainingInfo;
  response: TrainStartResponse;
  onDone: () => void;
}) {
  const log = response.result.log;
  const [pct, setPct] = useState(0);
  const [shownIdx, setShownIdx] = useState(0);
  const startedAt = useRef<number>(0);

  useEffect(() => {
    let raf = 0;
    function step(now: number) {
      if (startedAt.current === 0) startedAt.current = now;
      const elapsed = now - startedAt.current;
      const ratio = Math.min(1, elapsed / ANIMATION_MS);
      setPct(ratio);
      const idx = Math.min(log.length, Math.ceil(log.length * ratio));
      setShownIdx(idx);
      if (ratio < 1) raf = requestAnimationFrame(step);
      else onDone();
    }
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [log.length, onDone]);

  const visible = log.slice(Math.max(0, shownIdx - 25), shownIdx);

  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-black/85 p-4">
      <div className="tibia-panel w-full max-w-2xl p-4">
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <TrainingIcon skill={info.active_skill} size={48} />
            <div>
              <p className="font-pixel text-base uppercase text-[var(--accent-strong)]">
                Training {info.skill_label}
              </p>
              <p className="text-xs text-[var(--foreground)]/70">
                Current level {info.current_skill}
              </p>
            </div>
          </div>
          <span className="font-pixel text-xs text-[var(--accent)]">
            {Math.floor(pct * response.result.totalSeconds)}s / {response.result.totalSeconds}s
          </span>
        </div>
        <Bar value={pct * 100} max={100} type="xp" label={`${Math.floor(pct * 100)}%`} />
        <div className="mt-3 h-60 overflow-y-auto rounded-md border border-[var(--panel-border)]/60 bg-black/60 p-2 font-mono text-[11px] leading-snug">
          {visible.map((e, i) => (
            <LogLine key={i + (shownIdx - visible.length)} entry={e} />
          ))}
        </div>
      </div>
    </div>
  );
}

function LogLine({ entry }: { entry: TrainingLogEntry }) {
  return (
    <p
      className={cn(
        entry.kind === 'level_up' && 'text-amber-300 font-bold',
        entry.kind === 'system' && 'text-[var(--accent-strong)]',
        entry.kind === 'attempt' && 'text-[var(--foreground)]/80',
      )}
    >
      <span className="text-[var(--foreground)]/40">[{String(entry.t).padStart(4, '0')}s]</span>{' '}
      {entry.message}
    </p>
  );
}

function SummaryPanel({
  info,
  resp,
  duration,
}: {
  info: TrainingInfo;
  resp: TrainStartResponse;
  duration: number;
}) {
  const { result, end_skill, next_progress_pct } = resp;
  const levelledUp = end_skill > result.startSkill;
  return (
    <div>
      <div className="flex items-center gap-2">
        <TimerReset className="h-5 w-5 text-[var(--accent-strong)]" />
        <h2 className="font-pixel text-lg uppercase text-[var(--accent-strong)]">
          Training Complete
        </h2>
      </div>
      <p className="mt-2 text-sm">
        You trained for <span className="font-semibold">{duration} min</span> and
        gained{' '}
        <span className="text-amber-300 font-semibold">
          {formatNumber(result.triesGained)}
        </span>{' '}
        {info.skill_label.toLowerCase()} tries.
      </p>
      {levelledUp ? (
        <p className="mt-2 text-sm text-amber-300">
          Skill increased from <span className="font-semibold">{result.startSkill}</span>{' '}
          to <span className="font-semibold">{end_skill}</span>!
        </p>
      ) : (
        <p className="mt-2 text-sm text-[var(--foreground)]/70">
          Skill still at {end_skill}. {next_progress_pct}% to {end_skill + 1}.
        </p>
      )}
      {result.shielding ? (
        <p className="mt-2 text-sm text-[var(--foreground)]/80">
          Shielding trained in parallel: +
          <span className="text-amber-300 font-semibold">
            {formatNumber(result.shielding.triesGained)}
          </span>{' '}
          tries
          {result.shielding.endSkill > result.shielding.startSkill ? (
            <>
              {' '}— skill increased from{' '}
              <span className="font-semibold">{result.shielding.startSkill}</span> to{' '}
              <span className="font-semibold">{result.shielding.endSkill}</span>!
            </>
          ) : (
            <> (now {result.shielding.endSkill}).</>
          )}
        </p>
      ) : null}
      <div className="mt-3">
        <Bar
          value={next_progress_pct}
          max={100}
          type="skill"
          label={`${next_progress_pct}% to ${end_skill + 1}`}
        />
      </div>
    </div>
  );
}
