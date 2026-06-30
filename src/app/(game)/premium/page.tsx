import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { getCharacterByUserId } from '@/lib/game/character-service';
import { PremiumStoreClient } from './premium-store-client';

export default async function PremiumPage({
  searchParams,
}: {
  searchParams?: Promise<{ checkout?: string }>;
}) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/login');
  const character = await getCharacterByUserId(supabase, user.id);
  if (!character) redirect('/create');

  const sp = (await searchParams) ?? {};
  const legacyStripePremiumEnabled = process.env.LEGACY_STRIPE_PREMIUM_ENABLED === 'true';

  return (
    <PremiumStoreClient
      characterId={character.id}
      characterName={character.name}
      checkout={sp.checkout}
      legacyStripePremiumEnabled={legacyStripePremiumEnabled}
    />
  );
}
