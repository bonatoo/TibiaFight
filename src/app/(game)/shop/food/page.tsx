import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { getCharacterByUserId, getInventory, getItems } from '@/lib/game/character-service';
import { ShopClient } from '../shop-client';
import { SubShopNav } from '../sub-shop-nav';
import { filterShopItems } from '../shop-categories';

export default async function FoodShopPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/login');
  const character = await getCharacterByUserId(supabase, user.id);
  if (!character) redirect('/create');
  const items = filterShopItems(await getItems(supabase), 'food');
  const inventory = await getInventory(supabase, character.id);
  return (
    <div>
      <SubShopNav gold={character.gold} />
      <ShopClient character={character} items={items} inventory={inventory} category="food" />
    </div>
  );
}
