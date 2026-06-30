'use client';

import { Shirt, Crown, Sparkles } from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  premiumMountLabel,
  premiumOutfitLabel,
  premiumTitleLabel,
} from '@/lib/game/premium-cosmetics-display';

export type PremiumBadgeCharacter = {
  name: string;
  premium_cosmetic_title?: string | null;
  premium_name_glow?: string | null;
  premium_outfit_id?: string | null;
  premium_mount_id?: string | null;
};

const GLOW_CLASS: Record<string, string> = {
  gold: 'text-[#FFD700] drop-shadow-[0_0_10px_rgba(255,215,0,0.55)]',
  purple: 'text-[#c9a0ff] drop-shadow-[0_0_10px_rgba(138,43,226,0.45)]',
};

export function PremiumCharacterBadge({
  character,
  premiumActive,
  nameClassName,
  compact = false,
}: {
  character: PremiumBadgeCharacter;
  premiumActive: boolean;
  /** Extra classes on the name span (e.g. font-pixel). */
  nameClassName?: string;
  compact?: boolean;
}) {
  const title = premiumTitleLabel(character.premium_cosmetic_title);
  const outfit = premiumOutfitLabel(character.premium_outfit_id);
  const mount = premiumMountLabel(character.premium_mount_id);
  const glow = character.premium_name_glow;
  const showCosmetics = premiumActive && (!!title || !!outfit || !!mount || !!glow);

  const nameTone =
    premiumActive && glow && GLOW_CLASS[glow]
      ? GLOW_CLASS[glow]
      : premiumActive
        ? 'text-[#FFD700] drop-shadow-[0_0_6px_rgba(255,215,0,0.35)]'
        : 'text-[var(--foreground)]';

  return (
    <div className={cn('flex min-w-0 flex-col gap-0.5', compact && 'gap-0')}>
      <span className={cn('truncate font-semibold', nameTone, nameClassName)}>{character.name}</span>
      {showCosmetics ? (
        <>
          {title ? (
            <span className="truncate text-[10px] font-medium uppercase tracking-wide text-[#FFD700]/85">
              {title}
            </span>
          ) : null}
          {(outfit || mount) && !compact ? (
            <div className="flex flex-wrap gap-1 pt-0.5">
              {outfit ? (
                <span className="inline-flex items-center gap-0.5 rounded border border-[#FFD700]/35 bg-black/35 px-1.5 py-0.5 text-[9px] text-[#e8e0f0]/80">
                  <Shirt className="h-3 w-3 shrink-0 text-[#FFD700]/90" aria-hidden />
                  {outfit}
                </span>
              ) : null}
              {mount ? (
                <span className="inline-flex items-center gap-0.5 rounded border border-[#4B0082]/45 bg-black/35 px-1.5 py-0.5 text-[9px] text-[#e8e0f0]/80">
                  <Sparkles className="h-3 w-3 shrink-0 text-[#c9a0ff]" aria-hidden />
                  {mount}
                </span>
              ) : null}
            </div>
          ) : null}
          {compact && (outfit || mount) ? (
            <span className="flex items-center gap-1 text-[9px] text-[var(--foreground)]/55">
              {outfit ? (
                <span className="inline-flex items-center gap-0.5" title={outfit}>
                  <Shirt className="h-3 w-3 text-[#FFD700]/80" aria-hidden />
                </span>
              ) : null}
              {mount ? (
                <span className="inline-flex items-center gap-0.5" title={mount}>
                  <Sparkles className="h-3 w-3 text-[#c9a0ff]" aria-hidden />
                </span>
              ) : null}
            </span>
          ) : null}
        </>
      ) : premiumActive ? null : (
        /* Premium lapsed but cosmetics saved — subtle hint without glow */
        title || outfit || mount ? (
          <span className="flex items-center gap-1 text-[9px] text-[var(--foreground)]/35">
            <Crown className="h-3 w-3" aria-hidden />
            Cosmetics locked — renew Premium to display
          </span>
        ) : null
      )}
    </div>
  );
}
