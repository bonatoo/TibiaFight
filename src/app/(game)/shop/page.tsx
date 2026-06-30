import { redirect } from 'next/navigation';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { getCharacterByUserId } from '@/lib/game/character-service';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { FlaskConical, Soup, Sword } from 'lucide-react';
import { SubShopNav } from './sub-shop-nav';

/**
 * Shop landing page — three large cards leading to the Tibia 7.4 style
 * sub-shops. Each sub-shop has its own URL so links from quests, guides,
 * etc. can deep-link straight in.
 */
export default async function ShopLanding() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/login');
  const character = await getCharacterByUserId(supabase, user.id);
  if (!character) redirect('/create');

  const cards = [
    {
      href: '/shop/equipment',
      title: 'Equipment Shop',
      tagline: 'Weapons, armor, helmets, legs, boots and shields.',
      icon: Sword,
    },
    {
      href: '/shop/magic',
      title: 'Magic Shop',
      tagline: 'Health & mana potions plus blank runes for crafting.',
      icon: FlaskConical,
    },
    {
      href: '/shop/food',
      title: 'Food Shop',
      tagline: 'Bread, ham, fish and other Tibia 7.4 staples.',
      icon: Soup,
    },
  ];

  return (
    <div>
      <SubShopNav gold={character.gold} />
      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        {cards.map(({ href, title, tagline, icon: Icon }) => (
          <Link key={href} href={href} className="group">
            <Card className="h-full transition group-hover:border-[var(--accent)]">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Icon className="h-5 w-5 text-[var(--accent-strong)]" />
                  {title}
                </CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-xs text-[var(--foreground)]/70">{tagline}</p>
              </CardContent>
            </Card>
          </Link>
        ))}
      </div>
    </div>
  );
}
