import { redirect } from 'next/navigation';
import { createClient, createServiceClient } from '@/lib/supabase/server';
import { getCharacterByUserId } from '@/lib/game/character-service';
import { applyFoodManaRegen } from '@/lib/game/food-mana-service';
import { regenSoulPoints } from '@/lib/game/character-service';
import { GameNav } from '@/components/game-nav';

export default async function GameLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/login');

  const character = await getCharacterByUserId(supabase, user.id);
  if (character) {
    const service = createServiceClient();
    await regenSoulPoints(service, character);
    const afterSoul = (await getCharacterByUserId(supabase, user.id)) ?? character;
    await applyFoodManaRegen(service, afterSoul);
  }
  // Force character creation if missing.
  // Use process.env.PATHNAME workaround: we redirect everywhere except /create.
  // The /create page lives in the same route group; it must short-circuit if a
  // character already exists.
  // We can't easily access the current path from a server layout, so we just
  // redirect to /create when character is missing for *every* nested page.
  // /create page redirects back to /dashboard if a character already exists.
  if (!character) {
    redirect('/create');
  }

  return (
    <div className="game-shell mx-auto min-h-screen max-w-7xl px-3 pb-12 pt-3 sm:px-4">
      <GameNav />
      <main className="space-y-4">{children}</main>
    </div>
  );
}
