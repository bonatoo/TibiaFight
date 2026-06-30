import Link from 'next/link';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import {
  getCharacterByUserId,
  getInventory,
  aggregateEquipment,
} from '@/lib/game/character-service';
import { getDepot } from '@/lib/game/depot-service';
import { EquipmentPanel } from '@/components/game/equipment-panel';
import { VOCATIONS, expForLevel, maxHp, maxMana, maxCap } from '@/lib/tibia/vocations';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Bar } from '@/components/ui/bar';
import { Button } from '@/components/ui/button';
import { formatNumber } from '@/lib/utils';
import { Swords, Skull, Dumbbell, Crown, Sparkles, Map } from 'lucide-react';
import { DailyQuestsPanel } from '@/components/game/daily-quests-panel';
import {
  DashboardHeroPremiumHeading,
  DashboardMinimapPremiumBubble,
} from '@/components/game/dashboard-premium-character-surfaces';
import { DashboardHeroOutfit } from '@/components/DashboardHeroOutfit';
import { isPremiumActiveAt, loadPremiumContext } from '@/lib/game/premium-service';

const SKILL_LABELS: Record<string, string> = {
  fist: 'Fist Fighting',
  sword: 'Sword Fighting',
  axe: 'Axe Fighting',
  club: 'Club Fighting',
  distance: 'Distance Fighting',
  shielding: 'Shielding',
  magic: 'Magic Level',
};

export default async function DashboardPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/login');

  const character = await getCharacterByUserId(supabase, user.id);
  if (!character) redirect('/create');

  const [inventory, depot] = await Promise.all([
    getInventory(supabase, character.id),
    getDepot(supabase, character.id),
  ]);
  const equipment = aggregateEquipment(inventory);
  const v = VOCATIONS[character.vocation];

  const hpMax = maxHp(character.vocation, character.level);
  const mpMax = maxMana(character.vocation, character.level);
  const capMax = maxCap(character.vocation, character.level);

  const expCurrent = character.experience;
  const expThis = expForLevel(character.level);
  const expNext = expForLevel(character.level + 1);
  const expProg = expCurrent - expThis;
  const expNeed = expNext - expThis;

  const now = new Date();
  const { entitlements } = await loadPremiumContext(supabase, user.id, now);
  const premiumActive = isPremiumActiveAt(entitlements?.premium_expires_at ?? null, now);

  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-[280px_minmax(0,1fr)_320px]">
      <DailyQuestsPanel />

      <Card>
        <CardHeader>
          <CardTitle className="text-base leading-tight">
            <DashboardHeroPremiumHeading character={character} serverPremiumActive={premiumActive} />
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex items-center gap-3">
            <span className="text-5xl">{v.emoji}</span>
            <div>
              <p className={`font-pixel text-xl uppercase ${v.color}`}>{v.name}</p>
              <p className="text-xs text-[var(--foreground)]/70">Level {character.level}</p>
            </div>
          </div>

          <DashboardHeroOutfit />

          <div className="mt-4 space-y-2">
            <div>
              <p className="text-[10px] uppercase tracking-wide stat-hp">Hit Points</p>
              <Bar value={character.hp_current} max={hpMax} type="hp" />
            </div>
            <div>
              <p className="text-[10px] uppercase tracking-wide stat-mana">Mana</p>
              <Bar value={character.mana_current} max={mpMax} type="mana" />
            </div>
            <div>
              <p className="text-[10px] uppercase tracking-wide text-[var(--accent-strong)]">Experience</p>
              <Bar
                value={expProg}
                max={expNeed}
                type="xp"
                label={`${formatNumber(expProg)} / ${formatNumber(expNeed)}`}
              />
            </div>
          </div>

          <dl className="mt-4 space-y-1 text-xs">
            <div className="game-stat-row">
              <dt className="text-[var(--foreground)]/60">Gold</dt>
              <dd className="game-stat-value">{formatNumber(character.gold)} gp</dd>
            </div>
            <div className="game-stat-row">
              <dt className="text-[var(--foreground)]/60">Capacity</dt>
              <dd className="text-right">{formatNumber(capMax)} oz</dd>
            </div>
            <div className="game-stat-row">
              <dt className="text-[var(--foreground)]/60">Soul</dt>
              <dd className="game-stat-value stat-stamina">{character.soul_points}</dd>
            </div>
            <div className="game-stat-row">
              <dt className="text-[var(--foreground)]/60">Wins</dt>
              <dd className="text-right text-emerald-300">{character.wins}</dd>
            </div>
            <div className="game-stat-row">
              <dt className="text-[var(--foreground)]/60">Losses</dt>
              <dd className="text-right text-red-300">{character.losses}</dd>
            </div>
          </dl>

          <div className="mt-5 grid grid-cols-1 gap-2">
            <Link href="/arena">
              <Button className="w-full" size="lg">
                <Swords className="h-4 w-4" /> Fight in Arena
              </Button>
            </Link>
            <Link href="/hunt">
              <Button className="w-full" size="lg" variant="ghost">
                <Skull className="h-4 w-4" /> Hunting Grounds
              </Button>
            </Link>
            <Link href="/train">
              <Button className="w-full" size="lg" variant="ghost">
                <Dumbbell className="h-4 w-4" /> Training Grounds
              </Button>
            </Link>
            <Link href="/hunt?tab=boss">
              <Button className="w-full" size="lg" variant="ghost">
                <Crown className="h-4 w-4" /> World Boss
              </Button>
            </Link>
            <Link href="/runes">
              <Button className="w-full" size="lg" variant="ghost">
                <Sparkles className="h-4 w-4" /> Rune Workshop
              </Button>
            </Link>
          </div>
        </CardContent>
      </Card>

      <Card className="xl:row-span-2">
        <CardHeader>
          <CardTitle>Skills</CardTitle>
        </CardHeader>
        <CardContent>
          <ul className="space-y-1">
            {Object.entries(SKILL_LABELS).map(([key, label]) => {
              const value = (character.skills as Record<string, number>)[key] ?? 0;
              const valueColor = key === 'magic' ? 'stat-magic' : 'text-[var(--accent-strong)]';
              return (
                <li key={key} className="game-stat-row">
                  <span>{label}</span>
                  <span className={`game-stat-value ${valueColor}`}>{value}</span>
                </li>
              );
            })}
          </ul>
        </CardContent>
      </Card>

      <Card className="xl:row-span-2">
        <CardHeader>
          <CardTitle>Inventory</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="mini-map mb-3 min-h-[7.5rem] p-2">
            <div className="flex h-full flex-col justify-between">
              <div className="flex items-center justify-between text-[9px] uppercase tracking-wide text-[var(--foreground)]/65">
                <span className="flex items-center gap-1">
                  <Map className="h-3 w-3 text-[var(--mana)]" />
                  Minimap
                </span>
                <span className="text-[var(--stamina)]">Online</span>
              </div>
              <DashboardMinimapPremiumBubble character={character} serverPremiumActive={premiumActive} />
            </div>
          </div>
          <EquipmentPanel inventory={inventory} depot={depot} />
          <div className="mt-3 grid grid-cols-3 gap-2 text-center text-xs">
            <div className="tibia-panel-inset p-2">
              <p className="text-[var(--foreground)]/60">Atk</p>
              <p className="font-pixel text-[var(--accent-strong)]">{equipment.weaponAtk}</p>
            </div>
            <div className="tibia-panel-inset p-2">
              <p className="text-[var(--foreground)]/60">Def</p>
              <p className="font-pixel text-[var(--accent-strong)]">{equipment.shieldDef}</p>
            </div>
            <div className="tibia-panel-inset p-2">
              <p className="text-[var(--foreground)]/60">Arm</p>
              <p className="font-pixel text-[var(--accent-strong)]">{equipment.armor}</p>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
