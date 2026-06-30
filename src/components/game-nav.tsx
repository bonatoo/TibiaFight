'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  Swords,
  Store,
  Trophy,
  Home,
  LogOut,
  Skull,
  Dumbbell,
  Sparkles,
  Warehouse,
  Crown,
  UserRound,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { createClient } from '@/lib/supabase/client';

// Top-level navigation. Boss lives inside /hunt as a sub-tab; History
// lives inside /arena as a sub-tab. Shop is a single entry that lands on
// the three-way Tibia 7.4 sub-shop picker.
const links = [
  { href: '/dashboard', label: 'Hero', icon: Home },
  { href: '/character', label: 'Character', icon: UserRound },
  { href: '/arena', label: 'Arena', icon: Swords },
  { href: '/hunt', label: 'Hunt', icon: Skull },
  { href: '/train', label: 'Train', icon: Dumbbell },
  { href: '/runes', label: 'Runes', icon: Sparkles },
  { href: '/shop', label: 'Shop', icon: Store },
  { href: '/premium', label: 'Premium', icon: Crown },
  { href: '/depot', label: 'Depot', icon: Warehouse },
  { href: '/leaderboard', label: 'Ranking', icon: Trophy },
];

export function GameNav() {
  const pathname = usePathname();
  const router = useRouter();
  const supabase = createClient();

  async function handleLogout() {
    await supabase.auth.signOut();
    router.push('/');
    router.refresh();
  }

  return (
    <nav className="game-nav tibia-panel sticky top-0 z-30 mx-auto mb-4 flex max-w-7xl flex-wrap items-center justify-between gap-2 px-3 py-2">
      <Link href="/dashboard" className="font-pixel text-lg uppercase tracking-widest text-[var(--accent-strong)] drop-shadow-[0_0_12px_var(--glow-accent)]">
        TibiaArena
      </Link>
      <ul className="flex flex-wrap items-center gap-1">
        {links.map(({ href, label, icon: Icon }) => {
          // Sub-routes (e.g. /shop/equipment, /arena/battle/:id) keep the
          // matching top-level link highlighted.
          const active = pathname === href || pathname.startsWith(`${href}/`);
          return (
            <li key={href}>
              <Link
                href={href}
                className={cn(
                  'game-nav-link flex items-center gap-1 rounded-lg px-3 py-2 text-xs font-semibold uppercase tracking-wide transition',
                  active && 'game-nav-link-active',
                  href === '/premium' && 'text-[#FFD700] drop-shadow-[0_0_8px_rgba(255,215,0,0.35)]',
                  href === '/premium' && active && 'game-nav-link-active ring-1 ring-[#FFD700]/40',
                )}
              >
                <Icon className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">{label}</span>
              </Link>
            </li>
          );
        })}
        <li>
          <button
            onClick={handleLogout}
            className="game-nav-link flex items-center gap-1 rounded-lg px-3 py-2 text-xs font-semibold uppercase tracking-wide"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Exit</span>
          </button>
        </li>
      </ul>
    </nav>
  );
}
