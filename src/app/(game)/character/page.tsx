'use client';

/**
 * Example character / profile shell with outfit picker.
 *
 * Persistence:
 * - For now we keep the last saved outfit in React state and log to the console.
 * - Replace `setSavedOutfit` + console.log with your real flow:
 *   - Server: `await supabase.from('characters').update({ looktype, outfit_colors: { head, body, legs, feet }, ... }).eq('id', characterId)`
 *   - Or client Zustand store + optimistic UI, then PATCH to your API.
 */
import * as React from 'react';
import OutfitSelectorModal, { type OutfitSavePayload } from '@/components/OutfitSelectorModal';

export default function CharacterPage() {
  const [savedOutfit, setSavedOutfit] = React.useState<OutfitSavePayload | null>(null);

  const handleOutfitSave = (payload: OutfitSavePayload) => {
    console.log('[character] outfit saved', payload);

    // TODO: persist to DB / server action / API route (source of truth for the character row).
    // Example (pseudo):
    // await saveCharacterOutfitAction({ characterId, ...payload });

    // Local UI state until you wire the backend:
    setSavedOutfit(payload);
  };

  return (
    <div className="space-y-6">
      <header className="tibia-panel rounded-xl border border-[var(--panel-border)] bg-[var(--panel)]/85 p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]">
        <h1 className="font-[Verdana,Tahoma,sans-serif] text-lg font-bold uppercase tracking-wide text-[#c9b87c] drop-shadow-[0_1px_0_rgba(0,0,0,0.8)]">
          Character
        </h1>
        <p className="mt-1 max-w-2xl text-sm text-[var(--muted)]">
          Adjust your appearance. Outfit images load from{' '}
          <code className="rounded bg-black/30 px-1 text-xs text-[var(--accent-strong)]">/assets/outfits/</code>.
        </p>

        <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <OutfitSelectorModal
            triggerLabel="Change Outfit"
            triggerClassName="w-full min-h-[48px] px-6 text-sm sm:w-auto sm:min-w-[220px]"
            onSave={handleOutfitSave}
          />
        </div>
      </header>

      <section
        aria-label="Current outfit summary"
        className="tibia-panel rounded-xl border border-[var(--panel-border)] bg-[var(--panel-soft)]/90 p-4"
      >
        <h2 className="text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">Current outfit (client state)</h2>
        {savedOutfit ? (
          <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-[var(--muted)]">Looktype</dt>
              <dd className="font-mono text-[var(--foreground)]">{savedOutfit.looktype}</dd>
            </div>
            <div>
              <dt className="text-[var(--muted)]">Direction</dt>
              <dd className="font-mono text-[var(--foreground)]">{savedOutfit.direction}</dd>
            </div>
            <div>
              <dt className="text-[var(--muted)]">Head</dt>
              <dd className="font-mono text-[var(--foreground)]">{savedOutfit.head}</dd>
            </div>
            <div>
              <dt className="text-[var(--muted)]">Body</dt>
              <dd className="font-mono text-[var(--foreground)]">{savedOutfit.body}</dd>
            </div>
            <div>
              <dt className="text-[var(--muted)]">Legs</dt>
              <dd className="font-mono text-[var(--foreground)]">{savedOutfit.legs}</dd>
            </div>
            <div>
              <dt className="text-[var(--muted)]">Feet</dt>
              <dd className="font-mono text-[var(--foreground)]">{savedOutfit.feet}</dd>
            </div>
          </dl>
        ) : (
          <p className="mt-3 text-sm text-[var(--muted)]">
            No outfit saved in this session yet. Click <strong className="text-[var(--foreground)]">Change Outfit</strong> and press{' '}
            <strong className="text-[var(--foreground)]">Save</strong> in the modal.
          </p>
        )}
      </section>
    </div>
  );
}
