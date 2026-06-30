'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Coins, FlaskConical, Soup, Sword } from 'lucide-react';
import { cn } from '@/lib/utils';

interface SubShop {
  href: string;
  label: string;
  icon: typeof Sword;
}

const SUB_SHOPS: SubShop[] = [
  { href: '/shop/equipment', label: 'Equipment', icon: Sword },
  { href: '/shop/magic',     label: 'Magic',     icon: FlaskConical },
  { href: '/shop/food',      label: 'Food',      icon: Soup },
];

interface Props {
  gold: number;
}

/**
 * Horizontal sub-navigation displayed at the top of every Shop page.
 * Mobile responsive — chips wrap, the gold counter sits to the right.
 */
export function SubShopNav({ gold }: Props) {
  const pathname = usePathname();
  return (
    <div className="tibia-panel mb-3 flex flex-wrap items-center justify-between gap-2 p-2">
      <div className="flex flex-wrap gap-1">
        {SUB_SHOPS.map(({ href, label, icon: Icon }) => {
          const active = pathname === href;
          return (
            <Link
              key={href}
              href={href}
              className={cn(
                'flex items-center gap-1 rounded-md px-3 py-2 text-xs font-semibold uppercase tracking-wide transition',
                active
                  ? 'bg-[var(--accent)] text-[var(--background)]'
                  : 'text-[var(--foreground)]/80 hover:bg-[var(--panel-border)]/40',
              )}
            >
              <Icon className="h-3.5 w-3.5" />
              {label}
            </Link>
          );
        })}
      </div>
      <span className="flex items-center gap-1 px-2 text-sm text-[var(--accent-strong)]">
        <Coins className="h-4 w-4" /> {gold} gp
      </span>
    </div>
  );
}
