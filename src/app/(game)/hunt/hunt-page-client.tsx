'use client';

import { useState } from 'react';
import { Crown, Skull } from 'lucide-react';
import { cn, formatNumber } from '@/lib/utils';
import { HuntClient } from './hunt-client';
import { BossClient } from '../boss/boss-client';
import { PremiumCharacterBadge } from '@/components/game/premium-character-badge';
import { usePremiumStatus } from '@/hooks/use-premium-status';
import type { CharacterRow } from '@/lib/game/character-service';
import type { HuntingPlaceRow } from '@/lib/game/hunting-service';
import type { BossInfoView } from '@/lib/game/boss-service';
import type { HuntCharacterSnapshot } from '@/lib/tibia/hunting-simulator';
import { VOCATIONS, type Vocation } from '@/lib/tibia/vocations';

interface Props {
  character: CharacterRow;
  huntCharacter: HuntCharacterSnapshot;
  places: HuntingPlaceRow[];
  bossInfo: BossInfoView;
  initialTab: 'hunting' | 'boss';
  premiumActive: boolean;
}

/**
 * Client wrapper that toggles between the two PvE flows. Each side
 * preserves its own state when hidden via CSS rather than unmount/remount,
 * so the user can switch tabs mid-prep without losing form state.
 */
export function HuntPageClient({
  character,
  huntCharacter,
  places,
  bossInfo,
  initialTab,
  premiumActive,
}: Props) {
  const [tab, setTab] = useState<'hunting' | 'boss'>(initialTab);
  const v = VOCATIONS[character.vocation as Vocation];
  const premiumLive = usePremiumStatus(premiumActive);

  return (
    <div className="space-y-3">
      <div
        className={cn(
          'tibia-panel flex flex-wrap items-center justify-between gap-3 px-3 py-2',
          premiumLive &&
            'border-[#FFD700]/40 bg-[#1a1428]/35 shadow-[0_0_22px_rgba(255,215,0,0.14)] ring-1 ring-[#FFD700]/15',
        )}
      >
        <div className="flex min-w-0 items-center gap-2">
          <span className="shrink-0 text-2xl" aria-hidden>
            {v.emoji}
          </span>
          <div className="min-w-0">
            {premiumLive ? (
              <div className="mb-0.5 flex items-center gap-1">
                <Crown className="h-3.5 w-3.5 shrink-0 text-[#FFD700]" aria-hidden />
                <span className="text-[9px] font-bold uppercase tracking-[0.18em] text-[#FFD700]">
                  Premium Account
                </span>
              </div>
            ) : null}
            <PremiumCharacterBadge
              character={character}
              premiumActive={premiumLive}
              nameClassName="font-pixel text-sm uppercase text-[var(--accent-strong)] sm:text-base"
              compact
            />
          </div>
        </div>
        <p className="text-[10px] text-[var(--foreground)]/65 sm:text-xs">
          {v.name} · Lvl {character.level} · {formatNumber(character.gold)} gp
        </p>
      </div>

      <div className="tibia-panel inline-flex w-full max-w-lg gap-1 p-1">
        <TabButton
          active={tab === 'hunting'}
          onClick={() => setTab('hunting')}
          icon={<Skull className="h-3.5 w-3.5" />}
          label="Hunting"
        />
        <TabButton
          active={tab === 'boss'}
          onClick={() => setTab('boss')}
          icon={<Crown className="h-3.5 w-3.5" />}
          label="World Boss"
        />
      </div>

      <div className={tab === 'hunting' ? '' : 'hidden'}>
        <HuntClient
          character={character}
          huntCharacter={huntCharacter}
          places={places}
          premiumActive={premiumLive}
        />
      </div>
      <div className={tab === 'boss' ? '' : 'hidden'}>
        <BossClient character={character} initialInfo={bossInfo} />
      </div>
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
