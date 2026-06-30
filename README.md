# TibiaArena

A persistent **browser PvP arena** built on **authentic Tibia mechanics**.
Spiritual successor to Bitefight, but every formula — HP/MP curves, melee
damage, shielding, magic damage, skill advancement, experience — is taken
from the real Tibia tables.

Pick one of the four classic vocations (Knight, Paladin, Sorcerer, Druid),
gear up in the shop, and queue auto-resolved battles against other players
or AI training dummies.

## Tech Stack

- **Next.js 16** (App Router) + **TypeScript**
- **Tailwind CSS v4**
- **Supabase** (Auth + Postgres + RLS)
- **Zustand**-ready (state hooks scaffolded)
- **lucide-react** icons
- Pure-function combat engine in `src/lib/tibia/`

## Local setup

```bash
npm install

cp .env.example .env.local
# fill in NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY / SUPABASE_SERVICE_ROLE_KEY
```

### Database

Run `supabase/schema.sql` in the Supabase SQL editor (or
`supabase db push` if you use the CLI). The script creates:

- `profiles` (1-1 with `auth.users`)
- `characters` (vocation, level, exp, skills, gold, …)
- `items` (item catalogue, seeded)
- `inventory` (per-character ownership + equipped slot)
- `battle_logs` (full round history as JSONB)

It also seeds 4 AI training dummies so the arena is always populated.

### Run

```bash
npm run dev
```

Visit <http://localhost:3000>.

## Game flow

1. **Sign up** with email + password (Supabase Auth).
2. **Forge a hero** — pick one of the 4 Tibia vocations.
3. **Dashboard** shows your character sheet (HP/MP/XP bars, skills, equipment).
4. **Shop** — buy weapons, armor, shields and potions with gold.
5. **Arena** — `Find Opponent` matchmakes against a real player (±5 levels)
   or an AI dummy. The fight is auto-simulated with the Tibia formulas and
   the round log animates live (HP/MP bars, floating damage, shake on hit).
6. **Leaderboard** ranks by level / XP / win-rate.
7. **History** lists your last 40 battles.

## Tibia formulas reference

All implementations live in `src/lib/tibia/`:

| File | Contents |
|---|---|
| `vocations.ts` | HP/MP/Cap per level, skill multipliers, exp formula |
| `formulas.ts`  | Melee damage, armor reduction, shielding block, crit, magic dmg, skill advancement |
| `spells.ts`    | Per-vocation spellbook (Exori, Exura, Exevo Gran Mas Tera, …) |
| `combat.ts`    | Auto-resolved round-based battle engine (deterministic with seed) |

## What's next?

This commit ships the full MVP loop:
auth → character creation → dashboard → shop → arena → history → leaderboard.

Possible next features:
- Daily quests + first-win bonus
- Guilds / parties
- Imbuements + crit imbuement (formula already in `rollCritical`)
- Live realtime co-op battles via Supabase Realtime
- Pixel sprites instead of emoji portraits

## Disclaimer

Fan-made tribute. Tibia and its vocations © CipSoft GmbH. This project is
non-commercial and intended for educational purposes.
