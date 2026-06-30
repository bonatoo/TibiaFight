'use client';

import * as React from 'react';
import OutfitSelectorModal, {
  DEFAULTS,
  renderSouthPreviewCanvas,
  type OutfitSavePayload,
} from '@/components/OutfitSelectorModal';

/** Client island for dashboard: south outfit preview + change outfit modal. */
export function DashboardHeroOutfit() {
  const [outfit, setOutfit] = React.useState<OutfitSavePayload>(() => ({
    looktype: DEFAULTS.looktype,
    direction: 'south',
    head: DEFAULTS.head,
    body: DEFAULTS.body,
    legs: DEFAULTS.legs,
    feet: DEFAULTS.feet,
  }));

  const handleSave = (payload: OutfitSavePayload) => {
    setOutfit(payload);
    // Replace with persistence when ready, e.g. server action updating character.outfit_colors
  };

  return (
    <OutfitSelectorModal
      syncFrom={outfit}
      onSave={handleSave}
      renderTrigger={(open) => (
        <div className="mt-4 flex flex-col items-start gap-3 sm:flex-row sm:items-center">
          <HeroOutfitPreviewChip outfit={outfit} />
          <button
            type="button"
            onClick={open}
            className="rounded-md border border-[var(--panel-border)] bg-[var(--panel-soft)] px-3 py-2 text-xs font-semibold uppercase tracking-wide text-[var(--foreground)] transition hover:bg-[var(--panel)] hover:text-[var(--accent-strong)]"
          >
            Change Outfit
          </button>
        </div>
      )}
    />
  );
}

function HeroOutfitPreviewChip({ outfit }: { outfit: OutfitSavePayload }) {
  const canvasRef = React.useRef<HTMLCanvasElement>(null);

  React.useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    void renderSouthPreviewCanvas(canvas, {
      looktype: outfit.looktype,
      head: outfit.head,
      body: outfit.body,
      legs: outfit.legs,
      feet: outfit.feet,
    });
  }, [outfit.looktype, outfit.head, outfit.body, outfit.legs, outfit.feet]);

  return (
    <div className="flex items-center gap-2">
      <span className="text-[10px] uppercase tracking-wide text-[var(--foreground)]/55">Appearance</span>
      <canvas
        ref={canvasRef}
        width={HERO_PREVIEW_PX}
        height={HERO_PREVIEW_PX}
        className="block rounded border border-[var(--panel-border)] bg-[#1a1a24]
          [image-rendering:pixelated] [image-rendering:crisp-edges]"
        style={{
          backgroundImage:
            'repeating-linear-gradient(45deg,#222 0,#222 3px,#2a2a36 3px,#2a2a36 6px)',
        }}
        aria-label="Character outfit preview, facing south"
      />
    </div>
  );
}

const HERO_PREVIEW_PX = 80;
