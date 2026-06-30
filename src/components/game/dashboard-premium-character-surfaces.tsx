'use client';

import { Crown } from 'lucide-react';
import { cn } from '@/lib/utils';
import { usePremiumStatus } from '@/hooks/use-premium-status';
import { PremiumCharacterBadge, type PremiumBadgeCharacter } from '@/components/game/premium-character-badge';

export function DashboardMinimapPremiumBubble({
  character,
  serverPremiumActive,
}: {
  character: PremiumBadgeCharacter;
  serverPremiumActive: boolean;
}) {
  const premiumActive = usePremiumStatus(serverPremiumActive);

  return (
    <div
      className={cn(
        'self-center rounded-full border px-3 py-2 text-center transition',
        premiumActive
          ? 'border-[#FFD700]/65 bg-[#1a1428]/95 shadow-[0_0_22px_rgba(255,215,0,0.28)] ring-1 ring-[#FFD700]/20'
          : 'border-[var(--panel-border)]/45 bg-black/30',
      )}
    >
      {premiumActive ? (
        <div className="mb-1 flex items-center justify-center gap-1 border-b border-[#FFD700]/25 pb-1">
          <Crown className="h-3.5 w-3.5 shrink-0 text-[#FFD700]" aria-hidden />
          <span className="text-[9px] font-bold uppercase tracking-[0.2em] text-[#FFD700] drop-shadow-[0_0_8px_rgba(255,215,0,0.45)]">
            Premium Account
          </span>
        </div>
      ) : null}
      <PremiumCharacterBadge character={character} premiumActive={premiumActive} compact />
    </div>
  );
}

export function DashboardHeroPremiumHeading({
  character,
  serverPremiumActive,
}: {
  character: PremiumBadgeCharacter;
  serverPremiumActive: boolean;
}) {
  const premiumActive = usePremiumStatus(serverPremiumActive);

  return (
    <div className="space-y-1">
      {premiumActive ? (
        <div className="flex items-center gap-1.5">
          <Crown className="h-4 w-4 shrink-0 text-[#FFD700]" aria-hidden />
          <span className="text-[10px] font-bold uppercase tracking-[0.18em] text-[#FFD700] drop-shadow-[0_0_6px_rgba(255,215,0,0.4)]">
            Premium Account
          </span>
        </div>
      ) : null}
      <PremiumCharacterBadge character={character} premiumActive={premiumActive} />
    </div>
  );
}
