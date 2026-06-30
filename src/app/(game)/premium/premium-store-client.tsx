'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { Coins, Crown, Sparkles } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { LegacySubscriptionSku } from '@/lib/game/premium-catalog';
import { LEGACY_SUBSCRIPTION_SKUS } from '@/lib/game/premium-catalog';
import type { PremiumPointsPackageSku, PremiumStoreSku } from '@/lib/game/premium-store-catalog';
import {
  pointsGrantedForPackage,
  PREMIUM_POINTS_PACKAGES,
  PREMIUM_POINTS_PACKAGE_UI,
  PREMIUM_STORE_PP_COST,
} from '@/lib/game/premium-store-catalog';

type PremiumStatus = {
  premium_points: number;
  premium_depot_bonus_rows: number;
  premium_active: boolean;
  premium_expires_at: string | null;
  ms_remaining: number | null;
  boosts: { xp_7d: boolean; loot_7d: boolean };
};

type LedgerRow = {
  id: string;
  delta: number;
  description: string;
  created_at: string;
};

function formatLedgerTime(iso: string): string {
  try {
    const d = new Date(iso);
    return d.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

function formatRemaining(ms: number | null): string {
  if (ms == null || ms <= 0) return 'Free account';
  const days = Math.floor(ms / 86400000);
  const hours = Math.floor((ms % 86400000) / 3600000);
  if (days >= 1) return `${days} day${days === 1 ? '' : 's'}${hours > 0 ? ` ${hours}h` : ''} left`;
  return `${hours} hour${hours === 1 ? '' : 's'} left`;
}

function ppShortfall(balance: number | null, cost: number): number | null {
  if (balance === null) return null;
  const short = cost - balance;
  return short > 0 ? short : null;
}

function PpShortfallHint({ balance, cost }: { balance: number | null; cost: number }) {
  const short = ppShortfall(balance, cost);
  if (short == null) return null;
  return (
    <p className="mt-2 text-[11px] font-medium tracking-wide text-amber-200/95">
      You need {short.toLocaleString()} more PP
    </p>
  );
}

const LEGACY_SUBSCRIPTION_LABEL: Record<LegacySubscriptionSku, string> = {
  PREM_1M: '1 Month',
  PREM_3M: '3 Months',
  PREM_6M: '6 Months',
};

const BENEFITS: { id: string; title: string; hint: string }[] = [
  {
    id: 'p01',
    title: '+50% hunt XP (PvE)',
    hint: 'Monster kills grant bonus experience. Stacks with vocation pacing — arena unaffected.',
  },
  {
    id: 'p02',
    title: '+25% loot & gold',
    hint: 'More stacks from corpses and richer gold rolls — hunt simulator only.',
  },
  {
    id: 'p03',
    title: 'Premium outfits & mounts',
    hint: 'Golden Knight / Royal Dragon Slayer looks plus Golden Dragon, Shadow Pegasus, Royal War Horse.',
  },
  {
    id: 'p04',
    title: 'VIP hunting — Edron & Darashia',
    hint: 'Premium-only hubs around Edron city clusters and Darashia desert routes.',
  },
  {
    id: 'p05',
    title: '−20% hunt cooldown drift',
    hint: 'Potions & offensive runes cycle faster during hunts — not in arena.',
  },
  {
    id: 'p06',
    title: 'Expanded depot',
    hint: 'Premium raises row capacity (100 → 300 rows). Bonus PP upgrades stack on top.',
  },
  {
    id: 'p08',
    title: 'Auto-loot filter',
    hint: 'Whitelist/blacklist items stored on your entitlement profile.',
  },
  {
    id: 'p09',
    title: 'Priority login queue',
    hint: 'Admission sorting hook documented for Edge/socket layers.',
  },
  {
    id: 'p10',
    title: 'Titles & name glow',
    hint: 'Ten fantasy titles plus gold/purple cosmetic glow via cosmetics API.',
  },
  {
    id: 'p11',
    title: 'Daily chest ×2',
    hint: 'Claimed daily quests grant double XP & gold while Premium is active.',
  },
];

function MetalButton({
  children,
  className,
  disabled,
  onClick,
}: {
  children: React.ReactNode;
  className?: string;
  disabled?: boolean;
  onClick?: () => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={cn(
        'rounded-lg bg-gradient-to-b from-[#fff6b0] via-[#FFD700] to-[#b8860b] px-4 py-3 text-sm font-semibold text-black shadow-[0_0_22px_rgba(255,215,0,0.35)] transition hover:brightness-110 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40',
        className,
      )}
    >
      {children}
    </button>
  );
}

type Busy =
  | null
  | { kind: 'checkout'; pkg: PremiumPointsPackageSku }
  | { kind: 'spend'; sku: PremiumStoreSku }
  | { kind: 'legacy'; sku: LegacySubscriptionSku };

export function PremiumStoreClient({
  characterId,
  characterName,
  checkout,
  legacyStripePremiumEnabled = false,
}: {
  characterId: string;
  characterName: string;
  checkout?: string;
  legacyStripePremiumEnabled?: boolean;
}) {
  const [status, setStatus] = useState<PremiumStatus | null>(null);
  const [ledger, setLedger] = useState<LedgerRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<Busy>(null);
  const addPremiumPointsRef = useRef<HTMLElement>(null);

  const refresh = useCallback(async () => {
    setError(null);
    try {
      const [stRes, txRes] = await Promise.all([
        fetch('/api/premium/status'),
        fetch('/api/premium/transactions'),
      ]);
      const stJson = (await stRes.json()) as PremiumStatus | { error?: string };
      if (!stRes.ok) throw new Error((stJson as { error?: string }).error ?? 'Could not load Premium status');
      setStatus(stJson as PremiumStatus);
      const txJson = (await txRes.json()) as { transactions?: LedgerRow[]; error?: string };
      if (txRes.ok && Array.isArray(txJson.transactions)) setLedger(txJson.transactions);
      else setLedger([]);
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  useEffect(() => {
    const t = window.setTimeout(() => {
      void refresh();
    }, 0);
    return () => window.clearTimeout(t);
  }, [refresh]);

  useEffect(() => {
    if (checkout !== 'success') return;
    window.history.replaceState(null, '', '/premium');
  }, [checkout]);

  const timerLabel = useMemo(() => formatRemaining(status?.ms_remaining ?? null), [status?.ms_remaining]);

  async function checkoutPoints(pkg: PremiumPointsPackageSku) {
    setBusy({ kind: 'checkout', pkg });
    setError(null);
    try {
      const res = await fetch('/api/premium/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pp_package: pkg }),
      });
      const json = (await res.json()) as { url?: string; error?: string };
      if (!res.ok || !json.url) throw new Error(json.error ?? 'Checkout unavailable');
      globalThis.location.assign(json.url);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function spendSku(sku: PremiumStoreSku) {
    setBusy({ kind: 'spend', sku });
    setError(null);
    try {
      const res = await fetch('/api/premium/spend', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sku,
          ...(sku === 'BOOST_LEVEL_ONCE' ? { character_id: characterId } : {}),
        }),
      });
      const json = (await res.json()) as { error?: string; need_more_pp?: number };
      if (!res.ok) throw new Error(json.error ?? 'Purchase failed');
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function checkoutLegacy(sku: LegacySubscriptionSku) {
    setBusy({ kind: 'legacy', sku });
    setError(null);
    try {
      const res = await fetch('/api/premium/checkout-legacy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sku }),
      });
      const json = (await res.json()) as { url?: string; error?: string };
      if (!res.ok || !json.url) throw new Error(json.error ?? 'Legacy checkout unavailable');
      globalThis.location.assign(json.url);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  const ppBalance = status?.premium_points ?? null;
  const depotBonus = status?.premium_depot_bonus_rows ?? 0;

  return (
    <div className="relative overflow-hidden px-3 py-6 sm:px-8">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 opacity-[0.14]"
        style={{
          backgroundImage:
            'radial-gradient(circle at 20% 20%, #FFD700 0, transparent 35%), radial-gradient(circle at 80% 30%, #FFD700 0, transparent 28%), radial-gradient(circle at 50% 90%, #4B0082 0, transparent 40%)',
        }}
      />

      <div className="relative mx-auto max-w-6xl space-y-8">
        <header className="flex flex-col gap-4 border-b border-[#FFD700]/35 pb-6 lg:flex-row lg:items-start lg:justify-between">
          <div className="space-y-2">
            <p className="text-[11px] uppercase tracking-[0.35em] text-[#FFD700]/85">
              Premium Points · Luxe vault · Secure Stripe checkout
            </p>
            <h1
              className="text-3xl font-bold uppercase tracking-[0.18em] text-[#FFD700] drop-shadow-[0_0_18px_rgba(255,215,0,0.65)] sm:text-4xl"
              style={{ textShadow: '0 0 24px rgba(255,215,0,0.55)' }}
            >
              Premium Store
            </h1>
            <p className="max-w-xl text-sm text-[#e8e0f0]/80">
              Top up Premium Points with real money, then spend PP on subscriptions, boosts, cosmetics, and depot
              upgrades — all gold-and-amethyst chrome, zero arena pay-to-win.
            </p>
          </div>

          <div className="flex w-full flex-col gap-3 sm:flex-row lg:w-auto lg:flex-col">
            <div className="flex min-w-[240px] items-center gap-3 rounded-xl border border-[#FFD700]/55 bg-[#1a1428]/95 px-4 py-3 shadow-[0_0_34px_rgba(75,0,130,0.5)]">
              <button
                type="button"
                onClick={() =>
                  addPremiumPointsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                }
                className="flex h-12 w-12 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-[#FFD700]/45 bg-gradient-to-br from-[#FFD700]/30 via-[#FFD700]/10 to-[#4B0082]/35 shadow-[0_0_18px_rgba(255,215,0,0.25)] transition hover:brightness-110 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FFD700]"
                aria-label="Add Premium Points — scroll to packages"
              >
                <Coins className="h-6 w-6 text-[#FFD700]" strokeWidth={2.25} aria-hidden />
              </button>
              <div className="min-w-0 flex-1">
                <p className="text-[10px] font-semibold uppercase tracking-[0.28em] text-[#FFD700]/90">
                  Premium Points
                </p>
                <p className="truncate text-2xl font-bold tabular-nums text-[#FFF8DC] drop-shadow-[0_0_12px_rgba(255,215,0,0.35)]">
                  {ppBalance === null ? '…' : `${ppBalance.toLocaleString()} PP`}
                </p>
                <p className="mt-0.5 text-[11px] text-[#e8e0f0]/58">Depot bonus rows: +{depotBonus}</p>
              </div>
            </div>
            <div className="rounded-xl border border-[#4B0082]/55 bg-[#12081f]/90 px-4 py-3 text-sm text-[#e8e0f0]/90">
              <div className="flex items-center gap-2 text-[#FFD700]">
                <Crown className="h-5 w-5 shrink-0" />
                <span className="font-semibold">{timerLabel}</span>
              </div>
              <p className="mt-1 text-xs text-[#e8e0f0]/65">
                Hero <span className="font-semibold text-[#FFD700]/90">{characterName}</span>
              </p>
              {status?.premium_active && status?.premium_expires_at && (
                <p className="mt-2 text-[11px] text-[#e8e0f0]/55">
                  Premium time extends when you purchase account days with Premium Points.
                </p>
              )}
            </div>
          </div>
        </header>

        <section
          className="rounded-xl border border-[#4B0082]/45 bg-[#0c0814]/88 px-4 py-3 shadow-[inset_0_0_28px_rgba(75,0,130,0.2)]"
          aria-labelledby="pp-activity-heading"
        >
          <h3 id="pp-activity-heading" className="text-[11px] font-semibold uppercase tracking-[0.28em] text-[#FFD700]/85">
            Recent activity
          </h3>
          <p className="mt-1 text-[11px] text-[#e8e0f0]/50">Last five Premium Points movements</p>
          {ledger.length === 0 ? (
            <p className="mt-3 text-sm text-[#e8e0f0]/55">No Premium Points activity yet.</p>
          ) : (
            <ul className="mt-3 space-y-2">
              {ledger.map((row) => (
                <li
                  key={row.id}
                  className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 rounded-lg border border-[#FFD700]/10 bg-black/30 px-3 py-2 text-sm text-[#e8e0f0]/88"
                >
                  <span className="min-w-0 flex-1">{row.description}</span>
                  <span className="shrink-0 text-[11px] tabular-nums text-[#e8e0f0]/45">{formatLedgerTime(row.created_at)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        {checkout === 'success' && (
          <div className="rounded-lg border border-emerald-500/35 bg-emerald-950/35 px-3 py-2 text-sm text-emerald-50">
            Payment received — your Premium Points balance updates after Stripe notifies us (usually seconds).
          </div>
        )}
        {checkout === 'cancel' && (
          <div className="rounded-lg border border-amber-500/35 bg-amber-950/35 px-3 py-2 text-sm text-amber-50">
            Checkout canceled — no charges were made.
          </div>
        )}

        {error && (
          <div className="rounded-lg border border-rose-500/40 bg-rose-950/40 px-3 py-2 text-sm text-rose-100">{error}</div>
        )}

        <section
          ref={addPremiumPointsRef}
          id="add-premium-points"
          tabIndex={-1}
          className="rounded-xl border border-[#FFD700]/40 bg-[#0f0818]/90 p-4 shadow-[inset_0_0_50px_rgba(255,215,0,0.08)] outline-none focus-visible:ring-2 focus-visible:ring-[#FFD700]/40"
        >
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-[#FFD700]">
              <Sparkles className="h-5 w-5" />
              <h2 className="text-lg font-semibold uppercase tracking-wide">Add Premium Points</h2>
            </div>
            <p className="text-[11px] uppercase tracking-[0.25em] text-[#e8e0f0]/55">
              Real-money checkout · Stripe
            </p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {PREMIUM_POINTS_PACKAGES.map((pkg) => {
              const ui = PREMIUM_POINTS_PACKAGE_UI[pkg];
              const pts = pointsGrantedForPackage(pkg);
              const highlight = pkg === 'PP_600';
              return (
                <div
                  key={pkg}
                  className={cn(
                    'flex flex-col rounded-xl border bg-black/40 p-4',
                    highlight ? 'border-[#FFD700]/65 shadow-[0_0_28px_rgba(255,215,0,0.25)]' : 'border-[#4B0082]/45',
                  )}
                >
                  <p className="text-xs uppercase tracking-wide text-[#FFD700]/75">{pts} PP</p>
                  <p className="mt-2 text-2xl font-bold text-[#FFD700]">{ui.eurLabel}</p>
                  {ui.subtitle && (
                    <p className="text-[11px] font-medium uppercase tracking-wide text-[#ddaaff]/90">{ui.subtitle}</p>
                  )}
                  <MetalButton
                    className="mt-4 w-full text-xs"
                    disabled={busy !== null}
                    onClick={() => void checkoutPoints(pkg)}
                  >
                    {busy?.kind === 'checkout' && busy.pkg === pkg ? 'Redirecting…' : 'Buy Premium Points'}
                  </MetalButton>
                </div>
              );
            })}
          </div>
        </section>

        <section className="grid gap-6 lg:grid-cols-3">
          <div className="lg:col-span-2 space-y-4 rounded-xl border border-[#4B0082]/55 bg-[#12081f]/85 p-4 shadow-[inset_0_0_40px_rgba(75,0,130,0.35)]">
            <div className="flex items-center gap-2 text-[#FFD700]">
              <Crown className="h-4 w-4" />
              <h2 className="text-lg font-semibold uppercase tracking-wide">Premium Account</h2>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              {(
                [
                  { sku: 'PREM_1M' as const, label: '1 Month', note: 'Full Premium benefits' },
                  { sku: 'PREM_3M' as const, label: '3 Months', note: 'Bulk savings vs monthly' },
                  { sku: 'PREM_6M' as const, label: '6 Months', note: 'Best PP value · longest runway', highlight: true },
                ] as const
              ).map((p) => (
                <div
                  key={p.sku}
                  className={cn(
                    'flex flex-col rounded-lg border bg-black/35 p-3',
                    'highlight' in p && p.highlight
                      ? 'border-[#FFD700]/65 shadow-[0_0_26px_rgba(255,215,0,0.22)]'
                      : 'border-[#FFD700]/25',
                  )}
                >
                  <p className="text-xs uppercase tracking-wide text-[#FFD700]/75">{p.label}</p>
                  <p className="mt-2 text-2xl font-bold text-[#FFD700]">{PREMIUM_STORE_PP_COST[p.sku]} PP</p>
                  <p className="text-[11px] text-[#e8e0f0]/60">{p.note}</p>
                  <PpShortfallHint balance={ppBalance} cost={PREMIUM_STORE_PP_COST[p.sku]} />
                  <MetalButton
                    className="mt-4 w-full text-xs"
                    disabled={busy !== null || ppShortfall(ppBalance, PREMIUM_STORE_PP_COST[p.sku]) != null}
                    onClick={() => void spendSku(p.sku)}
                  >
                    {busy?.kind === 'spend' && busy.sku === p.sku ? 'Working…' : 'Purchase with PP'}
                  </MetalButton>
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-4 rounded-xl border border-[#FFD700]/30 bg-[#0f0f18]/95 p-4">
            <h3 className="text-sm font-semibold uppercase tracking-wide text-[#FFD700]">Boosts & upgrades</h3>
            <div className="space-y-3 text-sm">
              {(
                [
                  {
                    sku: 'BOOST_XP_7D' as const,
                    title: 'XP Boost (7 days)',
                    hint: 'Timed hunt XP multiplier — stacks with Premium Account (game cap applies).',
                  },
                  {
                    sku: 'BOOST_LOOT_7D' as const,
                    title: 'Loot Boost (7 days)',
                    hint: 'Richer stacks & gold from hunts for one week.',
                  },
                  {
                    sku: 'BOOST_LEVEL_ONCE' as const,
                    title: 'Instant Level +1',
                    hint: `Once per hero · max level 50 · applies to ${characterName}.`,
                  },
                  {
                    sku: 'DEPOT_PLUS_100_ROWS' as const,
                    title: 'Depot +100 rows',
                    hint: 'Permanent account-wide depot expansion — stacks with Premium baseline.',
                  },
                ] as const
              ).map((b) => (
                <div key={b.sku} className="rounded-lg border border-[#4B0082]/45 bg-[#1a1428]/70 p-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-semibold text-[#e8e0f0]">{b.title}</p>
                      <p className="text-[11px] text-[#e8e0f0]/60">{b.hint}</p>
                    </div>
                    <span className="shrink-0 font-semibold text-[#FFD700]">{PREMIUM_STORE_PP_COST[b.sku]} PP</span>
                  </div>
                  <PpShortfallHint balance={ppBalance} cost={PREMIUM_STORE_PP_COST[b.sku]} />
                  <MetalButton
                    className="mt-3 w-full text-xs"
                    disabled={busy !== null || ppShortfall(ppBalance, PREMIUM_STORE_PP_COST[b.sku]) != null}
                    onClick={() => void spendSku(b.sku)}
                  >
                    {busy?.kind === 'spend' && busy.sku === b.sku ? 'Working…' : 'Buy with PP'}
                  </MetalButton>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="rounded-xl border border-[#4B0082]/50 bg-[#120818]/85 p-4">
          <h3 className="mb-3 text-sm font-semibold uppercase tracking-wide text-[#FFD700]">Premium cosmetics unlocks</h3>
          <p className="mb-4 text-[12px] text-[#e8e0f0]/65">
            Outfits & mounts can be worn with an active Premium Account, or unlocked permanently here — then usable even
            on free time (titles & glow still require Premium Account).
          </p>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {(
              [
                {
                  sku: 'UNLOCK_OUTFIT_GOLDEN_KNIGHT' as const,
                  title: 'Golden Knight outfit',
                  hint: 'Radiant plate cosmetics.',
                },
                {
                  sku: 'UNLOCK_OUTFIT_ROYAL_DRAGON_SLAYER' as const,
                  title: 'Royal Dragon Slayer outfit',
                  hint: 'Elite hunter silhouette.',
                },
                {
                  sku: 'UNLOCK_MOUNT_GOLDEN_DRAGON' as const,
                  title: 'Golden Dragon mount',
                  hint: 'Coveted aerial prestige.',
                },
                {
                  sku: 'UNLOCK_MOUNT_SHADOW_PEGASUS' as const,
                  title: 'Shadow Pegasus mount',
                  hint: 'Twilight wing shimmer.',
                },
                {
                  sku: 'UNLOCK_MOUNT_ROYAL_WAR_HORSE' as const,
                  title: 'Royal War Horse mount',
                  hint: 'Classic regal steed.',
                },
              ] as const
            ).map((c) => (
              <div key={c.sku} className="rounded-lg border border-[#FFD700]/20 bg-black/35 p-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-semibold text-[#e8e0f0]">{c.title}</p>
                    <p className="text-[11px] text-[#e8e0f0]/58">{c.hint}</p>
                  </div>
                  <span className="shrink-0 font-semibold text-[#FFD700]">{PREMIUM_STORE_PP_COST[c.sku]} PP</span>
                </div>
                <PpShortfallHint balance={ppBalance} cost={PREMIUM_STORE_PP_COST[c.sku]} />
                <MetalButton
                  className="mt-3 w-full text-xs"
                  disabled={busy !== null || ppShortfall(ppBalance, PREMIUM_STORE_PP_COST[c.sku]) != null}
                  onClick={() => void spendSku(c.sku)}
                >
                  {busy?.kind === 'spend' && busy.sku === c.sku ? 'Working…' : 'Unlock'}
                </MetalButton>
              </div>
            ))}
          </div>
        </section>

        <section className="rounded-xl border border-[#4B0082]/45 bg-[#120818]/85 p-4">
          <h3 className="mb-3 text-sm font-semibold uppercase tracking-wide text-[#FFD700]">Premium benefits</h3>
          <ul className="grid gap-2 sm:grid-cols-2">
            {BENEFITS.map((b) => (
              <li
                key={b.id}
                title={b.hint}
                className="rounded-lg border border-[#FFD700]/15 bg-black/35 px-3 py-2 text-sm text-[#e8e0f0]/85"
              >
                <span className="font-semibold text-[#FFD700]/95">{b.title}</span>
                <span className="block text-[11px] text-[#e8e0f0]/60">{b.hint}</span>
              </li>
            ))}
          </ul>
        </section>

        {legacyStripePremiumEnabled && (
          <section className="rounded-xl border border-dashed border-[#FFD700]/35 bg-[#0a0612]/80 p-4">
            <h3 className="text-sm font-semibold uppercase tracking-wide text-[#FFD700]/90">
              Legacy fallback · Stripe subscription
            </h3>
            <p className="mt-2 max-w-3xl text-[12px] leading-relaxed text-[#e8e0f0]/65">
              Existing players can still renew{' '}
              <span className="font-medium text-[#e8e0f0]/85">Premium Account</span> with a direct Stripe subscription
              (billed by Stripe). New purchases should use Premium Points above — enable this path only while migrating.
            </p>
            <div className="mt-4 grid gap-2 sm:grid-cols-3">
              {LEGACY_SUBSCRIPTION_SKUS.map((sku) => (
                <div key={sku} className="rounded-lg border border-[#4B0082]/40 bg-black/30 p-3">
                  <p className="text-xs uppercase tracking-wide text-[#FFD700]/75">{LEGACY_SUBSCRIPTION_LABEL[sku]}</p>
                  <MetalButton
                    className="mt-3 w-full text-[11px]"
                    disabled={busy !== null}
                    onClick={() => void checkoutLegacy(sku)}
                  >
                    {busy?.kind === 'legacy' && busy.sku === sku ? 'Redirecting…' : 'Subscribe via Stripe'}
                  </MetalButton>
                </div>
              ))}
            </div>
          </section>
        )}

        <p className="text-center text-[11px] text-[#e8e0f0]/45">
          <Link href="/dashboard" className="underline decoration-[#FFD700]/40 underline-offset-4 hover:text-[#FFD700]">
            ← Back to hero
          </Link>
          {' · '}
          PayPal & crypto endpoints remain placeholders — Premium Points use Stripe only.
        </p>
      </div>
    </div>
  );
}
