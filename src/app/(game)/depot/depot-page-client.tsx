'use client';

import { useState } from 'react';
import { Handshake, Warehouse } from 'lucide-react';
import { cn } from '@/lib/utils';
import { DepotClient } from './depot-client';
import { MarketClient, type MarketInitialPayload } from '../market/market-client';
import type { CharacterRow, DepotRow, InventoryRow } from '@/lib/game/character-service';

interface DepotPayload {
  character: Pick<CharacterRow, 'id' | 'name' | 'gold'>;
  depot: DepotRow[];
  inventory: InventoryRow[];
  depotRowCount: number;
  depotMaxRows: number;
}

type DepotSection = 'depot' | 'market';

interface DepotPageClientProps {
  initialTab?: DepotSection;
  depotInitial: DepotPayload;
  marketInitial: MarketInitialPayload;
}

export function DepotPageClient({
  initialTab = 'depot',
  depotInitial,
  marketInitial,
}: DepotPageClientProps) {
  const [activeTab, setActiveTab] = useState<DepotSection>(initialTab);

  return (
    <div className="space-y-4">
      <div className="tibia-panel flex flex-wrap items-center justify-between gap-3 p-3">
        <div>
          <h1 className="font-pixel text-lg uppercase tracking-wider text-[var(--accent-strong)]">
            Depot
          </h1>
          <p className="mt-1 text-[11px] text-[var(--foreground)]/60">
            Safe storage and player trading in one place.
          </p>
        </div>
        <div className="inline-flex rounded-xl border border-[var(--panel-border)] bg-black/20 p-1">
          <DepotTabButton
            active={activeTab === 'depot'}
            icon={<Warehouse className="h-3.5 w-3.5" />}
            label="My Depot"
            onClick={() => setActiveTab('depot')}
          />
          <DepotTabButton
            active={activeTab === 'market'}
            icon={<Handshake className="h-3.5 w-3.5" />}
            label="Market"
            onClick={() => setActiveTab('market')}
          />
        </div>
      </div>

      {activeTab === 'depot' ? (
        <DepotClient initial={depotInitial} />
      ) : (
        <MarketClient initial={marketInitial} />
      )}
    </div>
  );
}

function DepotTabButton({
  active,
  icon,
  label,
  onClick,
}: {
  active: boolean;
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'inline-flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold uppercase tracking-wide transition',
        active
          ? 'bg-[var(--accent)]/20 text-[var(--accent-strong)] shadow-[0_0_16px_var(--glow-accent)]'
          : 'text-[var(--foreground)]/65 hover:bg-white/[0.05] hover:text-[var(--foreground)]',
      )}
    >
      {icon}
      {label}
    </button>
  );
}
