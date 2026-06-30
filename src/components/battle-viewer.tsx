'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { BattleResult, RoundEntry } from '@/lib/tibia/combat';
import { VOCATIONS, maxHp, maxMana, type Vocation } from '@/lib/tibia/vocations';
import { Bar } from '@/components/ui/bar';
import { VocationSprite } from '@/components/vocation-sprite';
import { cn } from '@/lib/utils';

export interface ViewerCombatant {
  id: string;
  name: string;
  vocation: Vocation;
  level: number;
}

interface Props {
  attacker: ViewerCombatant;
  defender: ViewerCombatant;
  result: BattleResult;
  speedMs?: number;
  onFinish?: () => void;
}

interface FloatingText {
  id: number;
  combatantId: string;
  text: string;
  color: string;
  variant: 'damage' | 'heal' | 'mana' | 'crit' | 'mp';
}

interface AttackFx {
  id: number;
  fromId: string;
  toId: string;
  kind: 'melee' | 'spell' | 'arrow';
  element?: string;
}

const SPELL_COLORS: Record<string, string> = {
  fire: '#ff6a1a',
  energy: '#9aa9ff',
  earth: '#6abe3b',
  ice: '#7adfff',
  death: '#7a3aa0',
  holy: '#f5d65a',
  physical: '#f3e6c4',
  healing: '#5fe07a',
};

export function BattleViewer({ attacker, defender, result, speedMs = 700, onFinish }: Props) {
  const [step, setStep] = useState(0);
  const [hp, setHp] = useState<Record<string, number>>({
    [attacker.id]: maxHp(attacker.vocation, attacker.level),
    [defender.id]: maxHp(defender.vocation, defender.level),
  });
  const [mp, setMp] = useState<Record<string, number>>({
    [attacker.id]: maxMana(attacker.vocation, attacker.level),
    [defender.id]: maxMana(defender.vocation, defender.level),
  });
  const [shake, setShake] = useState<string | null>(null);
  const [arenaShake, setArenaShake] = useState(false);
  const [floats, setFloats] = useState<FloatingText[]>([]);
  const [attackFx, setAttackFx] = useState<AttackFx | null>(null);
  const [lunge, setLunge] = useState<string | null>(null);
  const floatId = useRef(0);
  const attackId = useRef(0);
  const logRef = useRef<HTMLDivElement>(null);


  const pushFloat = useCallback(
    (combatantId: string, text: string, color: string, variant: FloatingText['variant']) => {
      const id = ++floatId.current;
      setFloats((cur) => [...cur, { id, combatantId, text, color, variant }]);
      setTimeout(() => setFloats((cur) => cur.filter((f) => f.id !== id)), 1100);
    },
    [],
  );

  const triggerAttackFx = useCallback((fromId: string, toId: string, kind: AttackFx['kind'], element?: string) => {
    const id = ++attackId.current;
    setAttackFx({ id, fromId, toId, kind, element });
    setLunge(fromId);
    setTimeout(() => setLunge(null), 240);
    setTimeout(() => {
      setAttackFx((cur) => (cur && cur.id === id ? null : cur));
    }, 500);
  }, []);

  const applyEntry = useCallback(
    (e: RoundEntry) => {
      if (e.hpAfter) setHp((cur) => ({ ...cur, ...e.hpAfter }));
      if (e.manaAfter) setMp((cur) => ({ ...cur, ...e.manaAfter }));

      const targetId = e.target;
      const actorId = e.actor;

      if (targetId && actorId && e.kind === 'attack_hit' && e.amount) {
        const targetMaxHp = maxHp(
          targetId === attacker.id ? attacker.vocation : defender.vocation,
          targetId === attacker.id ? attacker.level : defender.level,
        );
        const heavy = e.amount / targetMaxHp >= 0.18;
        setShake(targetId);
        if (heavy) {
          setArenaShake(true);
          setTimeout(() => setArenaShake(false), 320);
        }
        setTimeout(() => setShake(null), 280);
        const isDistance =
          (actorId === attacker.id ? attacker.vocation : defender.vocation) === 'paladin';
        triggerAttackFx(actorId, targetId, isDistance ? 'arrow' : 'melee');
        if (e.crit) {
          pushFloat(targetId, `-${e.amount}!`, '#ffb347', 'crit');
        } else {
          pushFloat(targetId, `-${e.amount}`, '#ff5a4a', 'damage');
        }
      } else if (targetId && actorId && e.kind === 'spell_damage' && e.amount) {
        const element = (e.message.match(/(\w+) damage\.$/) ?? [])[1] ?? 'physical';
        const color = SPELL_COLORS[element] ?? '#c499ff';
        const targetMaxHp = maxHp(
          targetId === attacker.id ? attacker.vocation : defender.vocation,
          targetId === attacker.id ? attacker.level : defender.level,
        );
        const heavy = e.amount / targetMaxHp >= 0.2;
        setShake(targetId);
        if (heavy) {
          setArenaShake(true);
          setTimeout(() => setArenaShake(false), 360);
        }
        setTimeout(() => setShake(null), 280);
        triggerAttackFx(actorId, targetId, 'spell', element);
        pushFloat(targetId, `-${e.amount}`, color, 'damage');
      } else if (e.kind === 'spell_heal' && e.amount && actorId) {
        pushFloat(actorId, `+${e.amount}`, '#5fe07a', 'heal');
      } else if (e.kind === 'potion_health' && e.amount && actorId) {
        pushFloat(actorId, `+${e.amount}`, '#5fe07a', 'heal');
      } else if (e.kind === 'potion_mana' && e.amount && actorId) {
        pushFloat(actorId, `+${e.amount}`, '#7aaaff', 'mp');
      } else if (e.kind === 'rune_heal' && e.amount && actorId) {
        pushFloat(actorId, `+${e.amount}`, '#d887ff', 'heal');
      } else if (e.kind === 'rune_damage' && e.amount && actorId && targetId) {
        pushFloat(targetId, `-${e.amount}`, '#ff7bd4', 'damage');
      } else if (e.kind === 'spell_buff' && actorId) {
        pushFloat(actorId, 'BUFF!', '#f5d65a', 'crit');
      } else if (e.kind === 'attack_block' && targetId) {
        pushFloat(targetId, 'BLOCK', '#7adfff', 'mp');
      } else if (e.kind === 'attack_miss' && targetId) {
        pushFloat(targetId, 'MISS', '#a8a8a8', 'mp');
      } else if (e.kind === 'regen' && actorId && e.regen) {
        if (e.regen.hp > 0) pushFloat(actorId, `+${e.regen.hp}`, '#6ecf9b', 'heal');
        if (e.regen.mp > 0) pushFloat(actorId, `+${e.regen.mp} MP`, '#8ab4ff', 'mp');
      }
    },
    [attacker, defender, triggerAttackFx, pushFloat],
  );

  useEffect(() => {
    if (step >= result.rounds.length) {
      onFinish?.();
      return;
    }
    const entry = result.rounds[step];
    const t = setTimeout(
      () => {
        applyEntry(entry);
        setStep((s) => s + 1);
      },
      step === 0 ? 300 : speedMs,
    );
    return () => clearTimeout(t);
  }, [step, result.rounds, speedMs, applyEntry, onFinish]);

  useEffect(() => {
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight, behavior: 'smooth' });
  }, [step]);

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
      <div
        className={cn(
          'arena-stage relative h-80 overflow-hidden rounded-md border-2 border-[var(--panel-border)] lg:col-span-2',
          arenaShake && 'arena-shake',
        )}
      >
        <ArenaBackdrop />
        <div className="relative z-10 grid h-full grid-cols-2">
          <CombatantSlot
            combatant={attacker}
            hp={hp[attacker.id]}
            mp={mp[attacker.id]}
            shaking={shake === attacker.id}
            lunging={lunge === attacker.id}
            facing="right"
            floats={floats.filter((f) => f.combatantId === attacker.id)}
          />
          <CombatantSlot
            combatant={defender}
            hp={hp[defender.id]}
            mp={mp[defender.id]}
            shaking={shake === defender.id}
            lunging={lunge === defender.id}
            facing="left"
            floats={floats.filter((f) => f.combatantId === defender.id)}
          />
        </div>
        {attackFx && (
          <AttackOverlay
            fx={attackFx}
            fromSide={attackFx.fromId === attacker.id ? 'left' : 'right'}
          />
        )}
      </div>

      <BattleLog
        rounds={result.rounds}
        step={step}
        speedMs={speedMs}
        attacker={attacker}
        defender={defender}
        logRef={logRef}
      />
    </div>
  );
}

function ArenaBackdrop() {
  return (
    <div aria-hidden className="absolute inset-0">
      {/* sky / ceiling gradient */}
      <div className="absolute inset-0 bg-[linear-gradient(180deg,#1c1207_0%,#2a1a0c_55%,#3a2614_100%)]" />
      {/* dungeon arches */}
      <svg
        viewBox="0 0 320 200"
        preserveAspectRatio="none"
        className="absolute inset-0 h-full w-full opacity-70"
        shapeRendering="crispEdges"
      >
        <defs>
          <pattern id="dungeon-floor" width="16" height="16" patternUnits="userSpaceOnUse">
            <rect width="16" height="16" fill="#4a2f17" />
            <rect x="0" y="0" width="16" height="1" fill="#2a1808" />
            <rect x="0" y="0" width="1" height="16" fill="#2a1808" />
            <rect x="2" y="2" width="2" height="2" fill="#5a3a1a" />
            <rect x="10" y="9" width="2" height="2" fill="#3a2614" />
          </pattern>
          <pattern id="dungeon-wall" width="24" height="12" patternUnits="userSpaceOnUse">
            <rect width="24" height="12" fill="#3a2614" />
            <rect x="0" y="0" width="24" height="1" fill="#1f1409" />
            <rect x="0" y="0" width="1" height="12" fill="#1f1409" />
            <rect x="12" y="6" width="1" height="6" fill="#1f1409" />
          </pattern>
        </defs>
        <rect x="0" y="0" width="320" height="130" fill="url(#dungeon-wall)" />
        <rect x="0" y="125" width="320" height="80" fill="url(#dungeon-floor)" />
        {/* arches */}
        <path d="M40 120 L40 70 Q60 40 80 70 L80 120 Z" fill="#1b1208" opacity="0.85" />
        <path d="M240 120 L240 70 Q260 40 280 70 L280 120 Z" fill="#1b1208" opacity="0.85" />
        {/* torch glows */}
        <circle cx="60" cy="55" r="14" fill="#f5b256" opacity="0.18" />
        <circle cx="260" cy="55" r="14" fill="#f5b256" opacity="0.18" />
      </svg>
      {/* vignette */}
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_50%,rgba(0,0,0,0.6)_100%)]" />
    </div>
  );
}

interface SlotProps {
  combatant: ViewerCombatant;
  hp: number;
  mp: number;
  shaking: boolean;
  lunging: boolean;
  facing: 'left' | 'right';
  floats: FloatingText[];
}

function CombatantSlot({ combatant, hp, mp, shaking, lunging, facing, floats }: SlotProps) {
  const v = VOCATIONS[combatant.vocation];
  const hpMax = maxHp(combatant.vocation, combatant.level);
  const mpMax = maxMana(combatant.vocation, combatant.level);
  return (
    <div className="relative flex h-full flex-col items-center justify-end px-3 pb-4">
      <div
        className={cn(
          'relative mb-2 flex h-28 w-28 items-end justify-center',
          shaking && 'hit-shake',
          lunging && (facing === 'right' ? 'lunge-right' : 'lunge-left'),
        )}
      >
        {/* shadow */}
        <span className="absolute bottom-0 h-2 w-20 rounded-[50%] bg-black/60 blur-[2px]" />
        <VocationSprite vocation={combatant.vocation} size={108} flip={facing === 'left'} />
        {floats.map((f) => (
          <span
            key={f.id}
            className={cn(
              'dmg-float pointer-events-none absolute left-1/2 top-1 -translate-x-1/2 text-base font-extrabold',
              f.variant === 'crit' && 'text-xl',
            )}
            style={{ color: f.color }}
          >
            {f.text}
          </span>
        ))}
      </div>
      <div className="z-10 w-full max-w-[200px] rounded border border-[var(--panel-border)] bg-black/60 p-1.5 text-center backdrop-blur-sm">
        <p className={cn('font-pixel text-[11px] uppercase leading-tight', v.color)}>
          {combatant.name}
        </p>
        <p className="text-[9px] uppercase text-[var(--foreground)]/60">
          {v.name} · lvl {combatant.level}
        </p>
        <Bar value={hp} max={hpMax} type="hp" className="mt-1" />
        <Bar value={mp} max={mpMax} type="mana" className="mt-1" />
      </div>
    </div>
  );
}

function AttackOverlay({ fx, fromSide }: { fx: AttackFx; fromSide: 'left' | 'right' }) {
  if (fx.kind === 'melee') {
    // Slash arc toward the opponent
    const flip = fromSide === 'left' ? '' : 'scale-x-[-1]';
    const left = fromSide === 'left' ? '40%' : 'auto';
    const right = fromSide === 'right' ? '40%' : 'auto';
    return (
      <div
        className={cn(
          'pointer-events-none absolute top-1/2 z-20 -translate-y-1/2',
          flip,
        )}
        style={{ left, right }}
      >
        <svg width="80" height="80" viewBox="0 0 80 80" className="slash-fx">
          <path
            d="M10 40 Q40 5 70 40"
            stroke="#f5d65a"
            strokeWidth="4"
            fill="none"
            strokeLinecap="round"
          />
          <path
            d="M16 44 Q40 14 64 44"
            stroke="#fff7d6"
            strokeWidth="2"
            fill="none"
            strokeLinecap="round"
          />
        </svg>
      </div>
    );
  }

  if (fx.kind === 'arrow') {
    const startLeft = fromSide === 'left' ? '28%' : '72%';
    const endLeft = fromSide === 'left' ? '72%' : '28%';
    return (
      <div
        className="pointer-events-none absolute top-[55%] z-20 h-1.5 w-3 -translate-y-1/2 arrow-fly"
        style={
          {
            ['--from' as string]: startLeft,
            ['--to' as string]: endLeft,
            background: '#c0c4cc',
            boxShadow: '0 0 4px #f5b256',
            left: startLeft,
          } as React.CSSProperties
        }
      />
    );
  }

  // spell
  const color = SPELL_COLORS[fx.element ?? 'physical'] ?? '#c499ff';
  const targetSide = fromSide === 'left' ? 'right' : 'left';
  const left = targetSide === 'left' ? '25%' : 'auto';
  const right = targetSide === 'right' ? '25%' : 'auto';
  return (
    <div
      className="pointer-events-none absolute top-[42%] z-20"
      style={{ left, right }}
    >
      <span
        className="spell-burst block h-20 w-20 rounded-full"
        style={{
          background: `radial-gradient(circle, ${color} 0%, ${color}55 35%, transparent 70%)`,
          boxShadow: `0 0 24px ${color}`,
        }}
      />
    </div>
  );
}

function BattleLog({
  rounds,
  step,
  speedMs,
  attacker,
  defender,
  logRef,
}: {
  rounds: RoundEntry[];
  step: number;
  speedMs: number;
  attacker: ViewerCombatant;
  defender: ViewerCombatant;
  logRef: React.RefObject<HTMLDivElement | null>;
}) {
  return (
    <div
      ref={logRef}
      className="tibia-log scrollbar-tibia h-80 overflow-y-auto rounded-md border-2 border-[var(--panel-border)] p-2 lg:col-span-1"
    >
      <div className="mb-1 flex items-center justify-between border-b border-[var(--panel-border)] pb-1 text-[10px] uppercase tracking-wider text-[var(--foreground)]/60">
        <span>Server Log</span>
        <span>
          {attacker.name} vs {defender.name}
        </span>
      </div>
      {rounds.slice(0, step).map((e, i) => {
        const elapsed = Math.floor((i * speedMs) / 1000);
        const mm = Math.floor(elapsed / 60).toString().padStart(2, '0');
        const ss = (elapsed % 60).toString().padStart(2, '0');
        return (
          <p key={i} className={cn('tibia-log-line', logColor(e))}>
            <span className="tibia-log-ts">{mm}:{ss}</span> {e.message}
          </p>
        );
      })}
    </div>
  );
}

function logColor(e: RoundEntry): string {
  switch (e.kind) {
    case 'attack_hit':
      return e.crit ? 'text-orange-300 font-semibold' : 'text-red-200';
    case 'spell_damage':
      return 'text-violet-300';
    case 'spell_heal':
    case 'potion_health':
      return 'text-emerald-300';
    case 'potion_mana':
      return 'text-blue-300';
    case 'rune_heal':
      return 'text-fuchsia-300';
    case 'rune_damage':
      return 'text-pink-300 font-semibold';
    case 'regen':
      return 'text-teal-300/90';
    case 'spell_buff':
      return 'text-yellow-200';
    case 'attack_block':
      return 'text-cyan-200';
    case 'attack_miss':
      return 'text-[var(--foreground)]/60';
    default:
      return 'text-[var(--accent-strong)] font-semibold';
  }
}
