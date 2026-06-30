-- TibiaArena database schema
-- Run inside the Supabase SQL editor (or via `supabase db push`).
-- Designed for the standard `auth.users` table.

------------------------------------------------------------
-- Extensions
------------------------------------------------------------
create extension if not exists "pgcrypto";

------------------------------------------------------------
-- Profiles (1-1 with auth.users)
------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  has_character boolean not null default false,
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

drop policy if exists "profiles self select" on public.profiles;
create policy "profiles self select" on public.profiles
  for select using (auth.uid() = id);

drop policy if exists "profiles self update" on public.profiles;
create policy "profiles self update" on public.profiles
  for update using (auth.uid() = id);

drop policy if exists "profiles self insert" on public.profiles;
create policy "profiles self insert" on public.profiles
  for insert with check (auth.uid() = id);

alter table public.profiles add column if not exists premium_points int not null default 50;
alter table public.profiles alter column premium_points set default 50;
alter table public.profiles add column if not exists premium_depot_bonus_rows int not null default 0;

------------------------------------------------------------
-- Auto-create profile on signup
------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  insert into public.profiles (id, email)
  values (new.id, coalesce(new.email, ''))
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

------------------------------------------------------------
-- Characters
------------------------------------------------------------
create table if not exists public.characters (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  name text not null unique,
  vocation text not null check (vocation in ('knight','paladin','sorcerer','druid')),
  -- Tibia 7.4: every new character starts at level 8 with 4200 XP, 185 HP, 35 mana.
  level int not null default 8,
  experience bigint not null default 4200,
  gold int not null default 100,
  hp_current int not null default 185,
  mana_current int not null default 35,
  skills jsonb not null default jsonb_build_object(
    'fist', 10, 'sword', 10, 'axe', 10, 'club', 10,
    'distance', 10, 'shielding', 10, 'magic', 0
  ),
  skill_tries jsonb not null default jsonb_build_object(
    'fist', 0, 'sword', 0, 'axe', 0, 'club', 0,
    'distance', 0, 'shielding', 0, 'magic', 0
  ),
  wins int not null default 0,
  losses int not null default 0,
  is_ai boolean not null default false,
  soul_points int not null default 100,
  last_soul_regen_at timestamptz not null default now(),
  -- Rune workshop: global craft cooldown; food mana buff (applied app-wide, not JSON).
  last_rune_craft_at timestamptz null,
  food_mana_regen_until timestamptz null,
  food_mana_regen_per_sec int null,
  last_food_mana_tick_at timestamptz null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Back-fill for existing installs (idempotent). Drops superseded rune-crafting columns from older drafts.
do $$ begin
  alter table public.characters add column if not exists soul_points int not null default 100;
  alter table public.characters add column if not exists last_soul_regen_at timestamptz not null default now();
  alter table public.characters add column if not exists last_first_win_date date;
  alter table public.characters add column if not exists last_rune_craft_at timestamptz null;
  alter table public.characters add column if not exists food_mana_regen_until timestamptz null;
  alter table public.characters add column if not exists food_mana_regen_per_sec int null;
  alter table public.characters add column if not exists last_food_mana_tick_at timestamptz null;
  alter table public.characters drop column if exists last_rune_spell_id;
  alter table public.characters drop column if exists runes_food_buff;
  alter table public.characters drop column if exists last_runes_page_heartbeat_at;
exception when others then null; end $$;

-- Tibia 7.4 level-8 starting baseline: no character may exist below level 8.
-- Bumps any legacy sub-8 character up to level 8 / 4200 XP / 185 HP / 35 mana.
update public.characters
   set level = 8,
       experience = greatest(experience, 4200),
       hp_current = greatest(hp_current, 185),
       mana_current = greatest(mana_current, 35)
 where level < 8;

create index if not exists characters_level_idx on public.characters (level desc, experience desc);
create index if not exists characters_wins_idx on public.characters (wins desc);

alter table public.characters enable row level security;

-- Authenticated users may read every character (needed for matchmaking & leaderboards).
drop policy if exists "characters read all" on public.characters;
create policy "characters read all" on public.characters
  for select using (auth.role() = 'authenticated');

drop policy if exists "characters owner insert" on public.characters;
create policy "characters owner insert" on public.characters
  for insert with check (auth.uid() = user_id);

drop policy if exists "characters owner update" on public.characters;
create policy "characters owner update" on public.characters
  for update using (auth.uid() = user_id);

------------------------------------------------------------
-- Item catalogue (static - seed data)
------------------------------------------------------------
create table if not exists public.items (
  id text primary key,
  name text not null,
  sprite_key text,                -- stable UI sprite id, e.g. plate_armor, steel_shield
  slot text not null,            -- weapon | shield | head | helmet | armor | legs | boots | amulet | ring | ammo | belt | none
  type text not null,            -- sword | axe | club | distance | wand | rod | armor | potion | rune ...
  atk int not null default 0,
  def int not null default 0,
  arm int not null default 0,
  range int not null default 1,
  level_req int not null default 1,
  vocation_req text,             -- comma list e.g. 'knight,paladin' or null = all
  price int not null default 0,
  description text
);

alter table public.items add column if not exists sprite_key text;

alter table public.items enable row level security;
drop policy if exists "items read all" on public.items;
create policy "items read all" on public.items
  for select using (auth.role() = 'authenticated');

------------------------------------------------------------
-- Inventory (owned items per character)
------------------------------------------------------------
create table if not exists public.inventory (
  id uuid primary key default gen_random_uuid(),
  character_id uuid not null references public.characters(id) on delete cascade,
  item_id text not null references public.items(id) on delete cascade,
  quantity int not null default 1,
  equipped_slot text,            -- if equipped, copy of items.slot, else null
  acquired_at timestamptz not null default now(),
  rarity jsonb
);

alter table public.inventory add column if not exists rarity jsonb;

create index if not exists inventory_character_idx on public.inventory (character_id);
create unique index if not exists inventory_one_per_slot
  on public.inventory (character_id, equipped_slot)
  where equipped_slot is not null;

alter table public.inventory enable row level security;

drop policy if exists "inventory owner all" on public.inventory;
create policy "inventory owner all" on public.inventory
  for all using (
    exists (
      select 1 from public.characters c
      where c.id = inventory.character_id and c.user_id = auth.uid()
    )
  ) with check (
    exists (
      select 1 from public.characters c
      where c.id = inventory.character_id and c.user_id = auth.uid()
    )
  );

------------------------------------------------------------
-- Depot (safe storage: not used by hunt/arena; backpack-only gameplay)
------------------------------------------------------------
create table if not exists public.depot (
  id uuid primary key default gen_random_uuid(),
  character_id uuid not null references public.characters(id) on delete cascade,
  item_id text not null references public.items(id) on delete cascade,
  quantity int not null check (quantity > 0 and quantity <= 100),
  acquired_at timestamptz not null default now(),
  rarity jsonb
);

alter table public.depot add column if not exists rarity jsonb;

create index if not exists depot_character_idx on public.depot (character_id);
create index if not exists depot_character_item_idx on public.depot (character_id, item_id);

alter table public.depot enable row level security;

drop policy if exists "depot owner all" on public.depot;
create policy "depot owner all" on public.depot
  for all using (
    exists (
      select 1 from public.characters c
      where c.id = depot.character_id and c.user_id = auth.uid()
    )
  ) with check (
    exists (
      select 1 from public.characters c
      where c.id = depot.character_id and c.user_id = auth.uid()
    )
  );

------------------------------------------------------------
-- Market (player-to-player offers; items escrowed in this row until sold/cancelled)
------------------------------------------------------------
create table if not exists public.market_listings (
  id uuid primary key default gen_random_uuid(),
  seller_id uuid not null references public.characters(id) on delete cascade,
  item_id text not null references public.items(id) on delete cascade,
  quantity int not null check (quantity > 0 and quantity <= 100),
  price_gold int not null check (price_gold > 0),
  -- Escrow offers: only `active` rows exist (buy/cancel delete the row; `sold`/`cancelled` reserved for future soft-delete).
  status text not null default 'active' check (status in ('active', 'sold', 'cancelled')),
  created_at timestamptz not null default now(),
  rarity jsonb
);

-- Older installs without `status`:
alter table public.market_listings add column if not exists status text not null default 'active';
alter table public.market_listings add column if not exists rarity jsonb;

create index if not exists market_listings_created_idx on public.market_listings (created_at desc);
create index if not exists market_listings_item_idx on public.market_listings (item_id);
create index if not exists market_listings_seller_idx on public.market_listings (seller_id);

alter table public.market_listings enable row level security;

drop policy if exists "market_listings read all" on public.market_listings;
create policy "market_listings read all" on public.market_listings
  for select using (auth.role() = 'authenticated');

-- Writes go through API + service role only (no insert/update/delete policy for JWT users).

-- Atomic market buy (service role / RPC): gold transfer, remove listing,
-- and deliver the bought item to the buyer depot.
------------------------------------------------------------
create or replace function public.market_buy(p_listing_id uuid, p_buyer_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_seller_id uuid;
  v_item_id text;
  v_quantity integer;
  v_price integer;
  v_rarity jsonb;
  v_buyer_gold integer;
  v_slot text;
  v_rem integer;
  v_room integer;
  v_depot_id uuid;
  v_add integer;
begin
  select ml.seller_id, ml.item_id, ml.quantity, ml.price_gold, ml.rarity
    into v_seller_id, v_item_id, v_quantity, v_price, v_rarity
    from public.market_listings ml
   where ml.id = p_listing_id
   for update;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'listing_not_found');
  end if;

  if v_seller_id = p_buyer_id then
    return jsonb_build_object('ok', false, 'error', 'cannot_buy_own_listing');
  end if;

  select c.gold into v_buyer_gold
    from public.characters c
   where c.id = p_buyer_id
   for update;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'buyer_not_found');
  end if;

  if v_buyer_gold < v_price then
    return jsonb_build_object('ok', false, 'error', 'not_enough_gold');
  end if;

  select i.slot into v_slot
    from public.items i
   where i.id = v_item_id;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'server_error');
  end if;

  perform 1 from public.characters c where c.id = v_seller_id for update;

  update public.characters c set gold = c.gold - v_price where c.id = p_buyer_id;
  update public.characters c set gold = c.gold + v_price where c.id = v_seller_id;

  delete from public.market_listings ml where ml.id = p_listing_id;

  v_rem := v_quantity;

  if v_slot = 'none' then
    while v_rem > 0 loop
      v_depot_id := null;
      v_room := null;

      select d.id, 100 - d.quantity
        into v_depot_id, v_room
        from public.depot d
       where d.character_id = p_buyer_id
         and d.item_id = v_item_id
         and d.quantity < 100
       order by d.quantity desc
       limit 1
       for update;

      if found and coalesce(v_room, 0) > 0 then
        v_add := least(v_rem, v_room);
        update public.depot d
           set quantity = d.quantity + v_add
         where d.id = v_depot_id;
        v_rem := v_rem - v_add;
      else
        v_add := least(v_rem, 100);
        insert into public.depot (character_id, item_id, quantity, rarity)
        values (p_buyer_id, v_item_id, v_add, v_rarity);
        v_rem := v_rem - v_add;
      end if;
    end loop;
  else
    insert into public.depot (character_id, item_id, quantity, rarity)
    select p_buyer_id, v_item_id, 1, v_rarity
      from generate_series(1, v_quantity);
  end if;

  return jsonb_build_object('ok', true);
exception
  when others then
    return jsonb_build_object('ok', false, 'error', 'server_error');
end;
$$;

grant execute on function public.market_buy(uuid, uuid) to service_role;

------------------------------------------------------------
-- Battle logs
------------------------------------------------------------
create table if not exists public.battle_logs (
  id uuid primary key default gen_random_uuid(),
  attacker_id uuid not null references public.characters(id) on delete cascade,
  defender_id uuid not null references public.characters(id) on delete cascade,
  winner_id uuid references public.characters(id) on delete set null,
  rounds jsonb not null,
  xp_attacker int not null default 0,
  xp_defender int not null default 0,
  gold_attacker int not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists battle_logs_attacker_idx on public.battle_logs (attacker_id, created_at desc);
create index if not exists battle_logs_defender_idx on public.battle_logs (defender_id, created_at desc);

alter table public.battle_logs enable row level security;

drop policy if exists "battle_logs read participants" on public.battle_logs;
create policy "battle_logs read participants" on public.battle_logs
  for select using (
    exists (
      select 1 from public.characters c
      where c.id in (battle_logs.attacker_id, battle_logs.defender_id)
        and c.user_id = auth.uid()
    )
  );

------------------------------------------------------------
-- Realtime arena sessions: one row per fight, fully resolved on the
-- server when an arena queue match is found. Both attacker and defender
-- subscribe (or poll) by id and replay the deterministic log on their
-- own client at the same speed, giving the appearance of a live shared
-- battle without needing any tick loop on the server.
--
-- Status flow: 'pending' (row written, log not yet attached) -> 'completed'.
-- For now the server writes 'completed' immediately because runBattle
-- returns synchronously; the row exists primarily so the defender can
-- discover the match and so a single canonical log is shared.
------------------------------------------------------------
create table if not exists public.battle_sessions (
  id uuid primary key default gen_random_uuid(),
  attacker_id uuid not null references public.characters(id) on delete cascade,
  defender_id uuid not null references public.characters(id) on delete cascade,
  status text not null default 'pending',         -- 'pending' | 'completed'
  winner_id uuid references public.characters(id) on delete set null,
  total_rounds int not null default 0,
  log jsonb not null default '[]'::jsonb,
  attacker_snapshot jsonb not null default '{}'::jsonb,  -- {name, vocation, level}
  defender_snapshot jsonb not null default '{}'::jsonb,
  rewards jsonb not null default '{}'::jsonb,            -- summary card payload
  rune_transfer jsonb not null default '{}'::jsonb,      -- {to_winner: {rune_id: qty, ...}}
  created_at timestamptz not null default now(),
  ended_at timestamptz
);

create index if not exists battle_sessions_attacker_idx on public.battle_sessions (attacker_id, created_at desc);
create index if not exists battle_sessions_defender_idx on public.battle_sessions (defender_id, created_at desc);

alter table public.battle_sessions enable row level security;

drop policy if exists "battle_sessions read participants" on public.battle_sessions;
create policy "battle_sessions read participants" on public.battle_sessions
  for select using (
    exists (
      select 1 from public.characters c
      where c.id in (battle_sessions.attacker_id, battle_sessions.defender_id)
        and c.user_id = auth.uid()
    )
  );

-- Realtime publication so defender clients can subscribe to inserts on
-- their own rows. Idempotent: ignore if already added.
do $$ begin
  alter publication supabase_realtime add table public.battle_sessions;
exception when others then null;
end; $$;

------------------------------------------------------------
-- Seed items (basic Tibia-style starter shop)
------------------------------------------------------------
insert into public.items (id, name, slot, type, atk, def, arm, range, level_req, vocation_req, price, description) values
  -- Weapons - Knight
  ('short_sword',     'Short Sword',     'weapon', 'sword', 11, 9,  0, 1, 1,  'knight',          25,  'A reliable knight starter blade.'),
  ('longsword',       'Longsword',       'weapon', 'sword', 18, 15, 0, 1, 8,  'knight',          160, 'Balanced sword for trained knights.'),
  ('knight_axe',      'Knight Axe',      'weapon', 'axe',   23, 16, 0, 1, 15, 'knight',          400, 'Heavy axe favoured by veterans.'),
  ('warhammer',       'Warhammer',       'weapon', 'club',  20, 17, 0, 1, 12, 'knight',          320, 'Crushing club for armoured foes.'),
  -- Weapons - Paladin
  ('spear',           'Spear',           'weapon', 'distance', 25, 4, 0, 4, 1,  'paladin',          12,  'Throwable spear, can be reused.'),
  ('royal_spear',     'Royal Spear',     'weapon', 'distance', 35, 5, 0, 5, 25, 'paladin',          280, 'Elite paladin throwing spear.'),
  -- Weapons - Sorcerer / Druid
  ('wand_of_vortex',  'Wand of Vortex',  'weapon', 'wand', 8, 0, 0, 3, 1,  'sorcerer',         15,  'Energy wand, 8-18 damage.'),
  ('wand_of_dragonbreath','Wand of Dragonbreath','weapon','wand',13,0,0,3,7,'sorcerer',          500, 'Fire wand, 13-25 damage.'),
  ('snakebite_rod',   'Snakebite Rod',   'weapon', 'rod',  8, 0, 0, 3, 1,  'druid',            15,  'Earth rod, 8-18 damage.'),
  ('moonlight_rod',   'Moonlight Rod',   'weapon', 'rod',  13, 0, 0, 3, 7, 'druid',            500, 'Ice rod, 13-25 damage.'),
  -- Shields
  ('wooden_shield',   'Wooden Shield',   'shield', 'shield', 0, 8, 0, 0, 1, 'knight,paladin',   12,  'Cheap basic shield.'),
  ('steel_shield',    'Steel Shield',    'shield', 'shield', 0, 24, 0, 0, 12,'knight,paladin',  300, 'Solid steel defence.'),
  ('spellbook',       'Spellbook',       'shield', 'spellbook', 0, 6, 0, 0, 1,'sorcerer,druid', 50,  'Mage shield, light defence.'),
  -- Helmets
  ('leather_helmet',  'Leather Helmet',  'helmet', 'armor', 0, 0, 1, 0, 1, null,                12,  'Soft leather cap.'),
  ('soldier_helmet',  'Soldier Helmet',  'helmet', 'armor', 0, 0, 4, 0, 8, 'knight,paladin',    110, 'Iron helmet of footsoldiers.'),
  ('mages_hat',       'Mage''s Hat',     'helmet', 'armor', 0, 0, 2, 0, 1, 'sorcerer,druid',    80,  'Pointy hat of arcane orders.'),
  -- Armor
  ('leather_armor',   'Leather Armor',   'armor',  'armor', 0, 0, 4, 0, 1, null,                35,  'Basic leather plates.'),
  ('chain_armor',     'Chain Armor',     'armor',  'armor', 0, 0, 7, 0, 8, 'knight,paladin',    200, 'Iron chains over leather.'),
  ('plate_armor',     'Plate Armor',     'armor',  'armor', 0, 0, 10,0, 15,'knight,paladin',    600, 'Full plate, stops swords.'),
  ('mages_robe',      'Mage''s Robe',    'armor',  'armor', 0, 0, 6, 0, 1, 'sorcerer,druid',    150, 'Robe woven with arcane thread.'),
  -- Legs
  ('leather_legs',    'Leather Legs',    'legs',   'armor', 0, 0, 2, 0, 1, null,                25,  'Tough leather pants.'),
  ('chain_legs',      'Chain Legs',      'legs',   'armor', 0, 0, 4, 0, 8, 'knight,paladin',    140, 'Chain trousers.'),
  ('plate_legs',      'Plate Legs',      'legs',   'armor', 0, 0, 7, 0, 15,'knight,paladin',    400, 'Heavy plate leggings.'),
  -- Boots
  ('leather_boots',   'Leather Boots',   'boots',  'armor', 0, 0, 1, 0, 1, null,                10,  'Plain travelling boots.'),
  ('steel_boots',     'Steel Boots',     'boots',  'armor', 0, 0, 3, 0, 15,'knight,paladin',    240, 'Steel-plated boots.'),
  -- Consumables (kept in inventory, used in battle)
  ('strong_health_potion','Strong Health Potion','none','potion', 0, 0, 0, 0, 1, null,           45,  'Heals 100-200 HP in battle.'),
  ('strong_mana_potion',  'Strong Mana Potion',  'none','potion', 0, 0, 0, 0, 1, null,           45,  'Restores 80-160 mana in battle.'),
  ('health_potion',       'Health Potion',       'none','potion', 0, 0, 0, 0, 1, null,           50,  'Heals 50-80 HP. Auto-used during hunts at low HP.'),
  ('mana_potion',         'Mana Potion',         'none','potion', 0, 0, 0, 0, 1, null,          100,  'Restores 70-120 MP. Auto-used during hunts at low MP (casters only).'),
  -- Runes (classic 7.4). Blank runes are sold at the shop. Filled runes are
  -- created via rune-making spells on the /runes page. Each unit in inventory
  -- counts as one charge (consumed per in-combat use).
  ('blank_rune',      'Blank Rune',           'none','rune', 0, 0, 0, 0, 1,  null,             20,  'A blank rune, ready to be inscribed with magic.'),
  ('ih_rune',         'Intense Healing Rune', 'none','rune', 0, 0, 0, 0, 1,  null,             25,  'Heals 80-120 HP when used. One charge.'),
  ('uh_rune',         'Ultimate Healing Rune','none','rune', 0, 0, 0, 0, 20, null,            175,  'Heals 180-260 HP when used. One charge.'),
  ('hmm_rune',        'Heavy Magic Missile',  'none','rune', 0, 0, 0, 0, 15, null,             70,  'Hurls a missile dealing 65-90 magic damage. One charge.'),
  ('sd_rune',         'Sudden Death Rune',    'none','rune', 0, 0, 0, 0, 30, null,            350,  'Strikes for 130-180 death damage. One charge.'),
  ('gfb_rune',        'Great Fireball',       'none','rune', 0, 0, 0, 0, 25, null,            120,  'Unleashes fire for 55-80 damage. One charge.'),
  -- Food (Tibia 7.4 Food Shop). All stackable, slot 'none', type 'food'.
  -- Mostly cosmetic / roleplay for now; a future stamina or regen system
  -- can hook off the `type='food'` filter.
  ('bread_food',      'Bread',                'none','food', 0, 0, 0, 0, 1, null,              3,  'A loaf of fresh bread.'),
  ('brown_bread',     'Brown Bread',          'none','food', 0, 0, 0, 0, 1, null,              4,  'Hearty brown bread, baker''s pride.'),
  ('cheese_food',     'Cheese',               'none','food', 0, 0, 0, 0, 1, null,              6,  'Aged cheese wedge.'),
  ('cooked_meat',     'Cooked Meat',          'none','food', 0, 0, 0, 0, 1, null,              8,  'Roasted hunk of meat.'),
  ('cooked_ham',      'Cooked Ham',           'none','food', 0, 0, 0, 0, 1, null,             10,  'Smoked ham, traveller''s favourite.'),
  ('fish_food',       'Fish',                 'none','food', 0, 0, 0, 0, 1, null,              5,  'Fresh river fish.'),
  ('salmon_food',     'Salmon',               'none','food', 0, 0, 0, 0, 1, null,             12,  'Pink-fleshed mountain salmon.'),
  ('apple_food',      'Apple',                'none','food', 0, 0, 0, 0, 1, null,              2,  'Crisp red apple.'),
  ('orange_food',     'Orange',               'none','food', 0, 0, 0, 0, 1, null,              3,  'Sweet orange from southern groves.'),
  ('banana_food',     'Banana',               'none','food', 0, 0, 0, 0, 1, null,              3,  'Yellow tropical fruit.'),
  ('mushroom_food',   'Brown Mushroom',       'none','food', 0, 0, 0, 0, 1, null,              4,  'Earthy cave mushroom.')
on conflict (id) do update set
  name = excluded.name, slot = excluded.slot, type = excluded.type,
  atk = excluded.atk, def = excluded.def, arm = excluded.arm,
  range = excluded.range, level_req = excluded.level_req,
  vocation_req = excluded.vocation_req, price = excluded.price,
  description = excluded.description;

------------------------------------------------------------
-- AI training dummies (so arena always has opponents)
------------------------------------------------------------
-- Fix for `characters_user_id_fkey` violation:
--   `characters.user_id` has an FK to `auth.users(id)`, so AI rows can't
--   point at random UUIDs. We therefore (1) keep the FK intact for real
--   players, (2) provision a single deterministic placeholder row in
--   `auth.users` with the fixed UUID `00000000-0000-0000-0000-000000000000`,
--   and (3) relax the `unique(user_id)` constraint into a partial unique
--   index that only applies to real players, so every AI character can
--   safely share that one placeholder UUID.

-- 1) Relax uniqueness so multiple AI rows can share the placeholder UUID
--    while real players still get one-character-per-account enforcement.
alter table public.characters drop constraint if exists characters_user_id_key;
create unique index if not exists characters_user_id_real_unique
  on public.characters (user_id)
  where is_ai = false;

-- 2) Provision a placeholder auth.users row used as the FK target for every
--    AI character. Idempotent via `on conflict (id) do nothing`. The
--    `handle_new_user` trigger will harmlessly create a matching profile row.
insert into auth.users (
  id, instance_id, aud, role, email,
  raw_app_meta_data, raw_user_meta_data,
  created_at, updated_at, email_confirmed_at
) values (
  '00000000-0000-0000-0000-000000000000',
  '00000000-0000-0000-0000-000000000000',
  'authenticated', 'service_role',
  'ai-dummies@tibiaarena.local',
  '{"provider":"system"}'::jsonb, '{}'::jsonb,
  now(), now(), now()
) on conflict (id) do nothing;

------------------------------------------------------------
-- Daily quests + progress tracking
------------------------------------------------------------
-- Track when a character last received the "first win of the day" bonus,
-- so we can hand out big XP/gold once per UTC day.
alter table public.characters
  add column if not exists last_first_win_date date;

-- Static catalogue of all daily-quest definitions. The set rotated to a
-- player on a given day is computed deterministically (see daily-quests.ts)
-- so every character sees the same set on the same day. Quests reset at
-- 00:00 UTC.
create table if not exists public.daily_quests (
  id text primary key,
  name text not null,
  description text not null,
  target int not null,
  reward_xp int not null,
  reward_gold int not null,
  metric text not null,                          -- wins | damage | win_vocation | fights | win_streak
  metric_value text,                             -- e.g. vocation name for win_vocation
  vocation_filter text                           -- only offered to this vocation (null = any)
);

alter table public.daily_quests enable row level security;
drop policy if exists "daily_quests read all" on public.daily_quests;
create policy "daily_quests read all" on public.daily_quests
  for select using (auth.role() = 'authenticated');

-- Per-character per-day progress. Rows are inserted lazily the first time
-- progress is recorded against a quest. The `quest_date` column stores the
-- UTC date the quest was active so old rows can be archived/cleaned.
create table if not exists public.daily_progress (
  id uuid primary key default gen_random_uuid(),
  character_id uuid not null references public.characters(id) on delete cascade,
  quest_id text not null references public.daily_quests(id) on delete cascade,
  quest_date date not null default (now() at time zone 'utc')::date,
  progress int not null default 0,
  claimed boolean not null default false,
  updated_at timestamptz not null default now(),
  unique (character_id, quest_id, quest_date)
);

create index if not exists daily_progress_character_date_idx
  on public.daily_progress (character_id, quest_date desc);

alter table public.daily_progress enable row level security;

drop policy if exists "daily_progress owner all" on public.daily_progress;
create policy "daily_progress owner all" on public.daily_progress
  for all using (
    exists (
      select 1 from public.characters c
      where c.id = daily_progress.character_id and c.user_id = auth.uid()
    )
  ) with check (
    exists (
      select 1 from public.characters c
      where c.id = daily_progress.character_id and c.user_id = auth.uid()
    )
  );

-- Seed the starter quest catalogue. Idempotent; tweak rewards here.
insert into public.daily_quests (id, name, description, target, reward_xp, reward_gold, metric, metric_value, vocation_filter) values
  ('win_3_arena',     'Three for Glory',     'Win 3 arena duels today.',                   3,    600, 150, 'wins',         null,        null),
  ('win_5_arena',     'Coliseum Champion',   'Win 5 arena duels today.',                   5,   1200, 300, 'wins',         null,        null),
  ('fight_5_arena',   'Battle Hardened',     'Enter the arena 5 times today (win or lose).', 5,    300, 100, 'fights',     null,        null),
  ('damage_3000',     'Drawing Blood',       'Deal 3,000 total damage in arena fights.',   3000,  400, 100, 'damage',     null,        null),
  ('damage_8000',     'Wrath Unleashed',     'Deal 8,000 total damage in arena fights.',   8000,  900, 200, 'damage',     null,        null),
  ('beat_knight',     'Plate-Cracker',       'Defeat 2 Knight opponents.',                 2,    500, 120, 'win_vocation','knight',    null),
  ('beat_paladin',    'Spear Dodger',        'Defeat 2 Paladin opponents.',                2,    500, 120, 'win_vocation','paladin',   null),
  ('beat_sorcerer',   'Mage Hunter',         'Defeat 2 Sorcerer opponents.',               2,    500, 120, 'win_vocation','sorcerer',  null),
  ('beat_druid',      'Grovekiller',         'Defeat 2 Druid opponents.',                  2,    500, 120, 'win_vocation','druid',     null),
  ('win_streak_3',    'Unbroken',            'Win 3 arena duels in a row.',                3,    700, 180, 'win_streak',   null,        null)
on conflict (id) do update set
  name = excluded.name,
  description = excluded.description,
  target = excluded.target,
  reward_xp = excluded.reward_xp,
  reward_gold = excluded.reward_gold,
  metric = excluded.metric,
  metric_value = excluded.metric_value,
  vocation_filter = excluded.vocation_filter;

------------------------------------------------------------
-- Cleanup of removed Realtime PvP feature (idempotent).
-- Safe to run on fresh DBs (no-ops) or upgraded DBs that previously had
-- the table; keep here so re-running schema.sql guarantees it's gone.
------------------------------------------------------------
do $$
begin
  begin
    execute 'alter publication supabase_realtime drop table public.pvp_challenges';
  exception when others then null;
  end;
end $$;
drop table if exists public.pvp_challenges cascade;

-- 3) Insert the four AI characters. Idempotent via `on conflict (name)`,
--    which leverages the existing `unique` constraint on `characters.name`.
-- AI opponents also obey the 7.4 level-8 baseline (every character >= level 8).
insert into public.characters (
  user_id, name, vocation, level, experience, hp_current, mana_current, skills, is_ai
) values
  ('00000000-0000-0000-0000-000000000000', 'Bonelord Trainer', 'knight',   8, 4200, 185, 35,
    '{"fist":10,"sword":25,"axe":10,"club":10,"distance":10,"shielding":20,"magic":0}'::jsonb, true),
  ('00000000-0000-0000-0000-000000000000', 'Apprentice Hex',   'sorcerer', 8, 4200, 185, 35,
    '{"fist":10,"sword":10,"axe":10,"club":10,"distance":10,"shielding":12,"magic":8}'::jsonb, true),
  ('00000000-0000-0000-0000-000000000000', 'Forest Walker',    'druid',    8, 4200, 185, 35,
    '{"fist":10,"sword":10,"axe":10,"club":10,"distance":10,"shielding":12,"magic":8}'::jsonb, true),
  ('00000000-0000-0000-0000-000000000000', 'Ranger Initiate',  'paladin',  8, 4200, 185, 35,
    '{"fist":10,"sword":10,"axe":10,"club":10,"distance":22,"shielding":15,"magic":2}'::jsonb, true)
on conflict (name) do nothing;

------------------------------------------------------------
-- Hunting Places (Tibia 7.4 PvE exping)
------------------------------------------------------------
-- A hunting place is a curated bundle of monsters with a danger rating and
-- recommended level band. Players pick one and a duration; the simulator
-- then runs the whole session in one shot and returns exp/gold/loot.

create table if not exists public.hunting_places (
  id text primary key,
  name text not null,
  description text not null,
  recommended_min_level int not null,
  recommended_max_level int not null,
  recommended_vocations text,                -- comma list e.g. 'knight,paladin' or null = all
  base_exp_per_hour int not null,            -- balance anchor for the simulator
  danger_level int not null check (danger_level between 1 and 5),
  background_class text,                     -- tailwind/css token used by /hunt cards
  sort_order int not null default 0
);

alter table public.hunting_places enable row level security;
drop policy if exists "hunting_places read all" on public.hunting_places;
create policy "hunting_places read all" on public.hunting_places
  for select using (auth.role() = 'authenticated');

alter table public.hunting_places add column if not exists loot_gold_min int null;
alter table public.hunting_places add column if not exists loot_gold_max int null;

create table if not exists public.monsters (
  id text primary key,
  name text not null,
  hp int not null,
  exp int not null,
  attack int not null,           -- max melee/ranged hit roll
  defense int not null default 0,
  armor int not null default 0,
  element text not null default 'physical',
  speed int not null default 100 -- relative speed; affects hit frequency
);

alter table public.monsters enable row level security;
drop policy if exists "monsters read all" on public.monsters;
create policy "monsters read all" on public.monsters
  for select using (auth.role() = 'authenticated');

-- Many-to-many: which monsters spawn in which hunting place + spawn weight.
create table if not exists public.hunting_place_monsters (
  place_id text not null references public.hunting_places(id) on delete cascade,
  monster_id text not null references public.monsters(id) on delete cascade,
  weight int not null default 1,
  primary key (place_id, monster_id)
);
alter table public.hunting_place_monsters enable row level security;
drop policy if exists "hpm read all" on public.hunting_place_monsters;
create policy "hpm read all" on public.hunting_place_monsters
  for select using (auth.role() = 'authenticated');

create table if not exists public.monster_loot (
  monster_id text not null references public.monsters(id) on delete cascade,
  item_id text not null references public.items(id) on delete cascade,
  chance numeric(5,4) not null check (chance > 0 and chance <= 1),
  min_amount int not null default 1,
  max_amount int not null default 1,
  primary key (monster_id, item_id)
);
alter table public.monster_loot enable row level security;
drop policy if exists "monster_loot read all" on public.monster_loot;
create policy "monster_loot read all" on public.monster_loot
  for select using (auth.role() = 'authenticated');

-- Spot-specific valuable drops. These overlay monster_loot for a given
-- hunting place so rares can stay authentic to each cave/lair route.
create table if not exists public.hunting_place_rare_loot (
  place_id text not null references public.hunting_places(id) on delete cascade,
  monster_id text not null references public.monsters(id) on delete cascade,
  item_id text not null references public.items(id) on delete cascade,
  chance numeric(6,5) not null check (chance > 0 and chance <= 1),
  min_amount int not null default 1,
  max_amount int not null default 1,
  primary key (place_id, monster_id, item_id)
);
alter table public.hunting_place_rare_loot enable row level security;
drop policy if exists "hunting_place_rare_loot read all" on public.hunting_place_rare_loot;
create policy "hunting_place_rare_loot read all" on public.hunting_place_rare_loot
  for select using (auth.role() = 'authenticated');

-- Per-character session log so we can show a "recent hunts" history later.
create table if not exists public.hunting_sessions (
  id uuid primary key default gen_random_uuid(),
  character_id uuid not null references public.characters(id) on delete cascade,
  place_id text not null references public.hunting_places(id) on delete cascade,
  duration_minutes int not null,
  exp_gained bigint not null default 0,
  gold_gained int not null default 0,
  monsters_killed int not null default 0,
  damage_dealt int not null default 0,
  damage_taken int not null default 0,
  died boolean not null default false,
  loot_summary jsonb not null default '[]'::jsonb,
  log jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

alter table public.hunting_sessions add column if not exists lootbag_enabled boolean not null default false;
alter table public.hunting_sessions add column if not exists lootbag_success boolean;
alter table public.hunting_sessions add column if not exists lootbag_bonus_gold int not null default 0;
alter table public.hunting_sessions add column if not exists lootbag_message text;

create index if not exists hunting_sessions_character_idx
  on public.hunting_sessions (character_id, created_at desc);

alter table public.hunting_sessions enable row level security;
drop policy if exists "hunting_sessions owner read" on public.hunting_sessions;
create policy "hunting_sessions owner read" on public.hunting_sessions
  for select using (
    exists (
      select 1 from public.characters c
      where c.id = hunting_sessions.character_id and c.user_id = auth.uid()
    )
  );

------------------------------------------------------------
-- Junk loot catalogue (purely sellable drops for hunting)
------------------------------------------------------------
-- Slot 'loot' = inventory-only collectible, no equip. Type 'loot' = vendor
-- trash. Price = sell-back gold the shop will buy them for later.
insert into public.items (id, name, slot, type, atk, def, arm, range, level_req, vocation_req, price, description) values
  ('meat',           'Meat',           'none', 'loot', 0, 0, 0, 0, 1, null, 5,    'Slab of raw meat.'),
  ('ham',            'Ham',            'none', 'loot', 0, 0, 0, 0, 1, null, 8,    'Cured ham, restores stamina.'),
  ('dragon_ham',     'Dragon Ham',     'none', 'loot', 0, 0, 0, 0, 1, null, 40,   'Steaming dragon-cut ham.'),
  ('rope',           'Rope',           'none', 'loot', 0, 0, 0, 0, 1, null, 50,   'A coil of sturdy rope.'),
  ('skull',          'Skull',          'none', 'loot', 0, 0, 0, 0, 1, null, 4,    'A bleached humanoid skull.'),
  ('ape_fur',        'Ape Fur',        'none', 'loot', 0, 0, 0, 0, 1, null, 35,   'Coarse ape pelt.'),
  ('tarantula_egg',  'Tarantula Egg',  'none', 'loot', 0, 0, 0, 0, 1, null, 60,   'A leathery spider egg.'),
  ('orc_tooth',      'Orc Tooth',      'none', 'loot', 0, 0, 0, 0, 1, null, 25,   'A jagged orc tooth.'),
  ('axe',            'Axe',            'weapon', 'axe', 14, 12, 0, 1, 1, 'knight', 25, 'Common axe head.'),
  ('double_axe',     'Double Axe',     'weapon', 'axe', 28, 23, 0, 1, 12, 'knight,paladin', 260, 'Heavy double-bladed axe.'),
  ('crown_helmet',   'Crown Helmet',   'helmet', 'armor', 0, 0, 6, 0, 35, 'knight,paladin', 1500, 'Royal helmet of the knights.'),
  ('crown_armor',    'Crown Armor',    'armor',  'armor', 0, 0, 13, 0, 35, 'knight,paladin', 4000, 'Gleaming knightly plate.'),
  ('royal_helmet',   'Royal Helmet',   'helmet', 'armor', 0, 0, 8, 0, 60, 'knight,paladin', 30000, 'The finest royal helmet.'),
  ('dragon_shield',  'Dragon Shield',  'shield', 'shield', 0, 32, 0, 0, 25, 'knight,paladin', 4000, 'Shield forged from dragon scale.'),
  ('dragon_scale_mail','Dragon Scale Mail','armor','armor', 0, 0, 15, 0, 40, 'knight,paladin', 40000, 'Iridescent dragon-scale armor.'),
  ('small_diamond',  'Small Diamond',  'none', 'loot', 0, 0, 0, 0, 1, null, 250,  'A glittering small diamond.'),
  ('gold_ring',      'Gold Ring',      'ring', 'ring', 0, 0, 0, 0, 1, null, 100,  'A simple gold ring.'),
  ('platinum_amulet','Platinum Amulet','amulet','amulet', 0, 0, 0, 0, 1, null, 250, 'A heavy platinum amulet.')
on conflict (id) do update set
  name = excluded.name, slot = excluded.slot, type = excluded.type,
  atk = excluded.atk, def = excluded.def, arm = excluded.arm,
  range = excluded.range, level_req = excluded.level_req,
  vocation_req = excluded.vocation_req, price = excluded.price,
  description = excluded.description;

-- Worm and bone are intentionally removed from the game. Cascades clear
-- inventory, depot, market listings and loot-table rows on existing installs.
update public.hunting_sessions
   set loot_summary = coalesce((
     select jsonb_agg(entry)
       from jsonb_array_elements(loot_summary) as entry
      where entry->>'item_id' not in ('worm', 'bone')
   ), '[]'::jsonb)
 where loot_summary::text like '%worm%'
    or loot_summary::text like '%bone%';

update public.hunting_sessions
   set log = coalesce((
     select jsonb_agg(entry)
       from jsonb_array_elements(log) as entry
      where lower(entry->>'message') not like '%worm%'
        and lower(entry->>'message') not like '%bone%'
   ), '[]'::jsonb)
 where lower(log::text) like '%worm%'
    or lower(log::text) like '%bone%';

do $$ begin
  if to_regclass('public.boss_rewards') is not null then
    update public.boss_rewards
       set item_id = null,
           item_quantity = 0
     where item_id in ('worm', 'bone');
  end if;
end $$;

delete from public.items
 where id in ('worm', 'bone');

-- Tibia 7.4 axe weapons. Price is the buy price / rare-drop valuation used by the shop.
insert into public.items
  (id, name, sprite_key, slot, type, atk, def, arm, range, level_req, vocation_req, price, description) values
  ('sickle',         'Sickle',         'sickle',         'weapon', 'weapon',  5,  4, 0, 1, 0, null,   10, 'One-handed axe weapon.'),
  ('scythe',         'Scythe',         'scythe',         'weapon', 'weapon',  8,  3, 0, 1, 0, null,   25, 'Two-handed axe weapon.'),
  ('hand_axe',       'Hand Axe',       'hand_axe',       'weapon', 'weapon', 10,  5, 0, 1, 0, null,   18, 'One-handed axe weapon.'),
  ('axe',            'Axe',            'axe',            'weapon', 'weapon', 12,  6, 0, 1, 0, null,   40, 'One-handed axe weapon.'),
  ('golden_sickle',  'Golden Sickle',  'golden_sickle',  'weapon', 'weapon', 13,  6, 0, 1, 0, null,   20, 'One-handed axe weapon.'),
  ('hatchet',        'Hatchet',        'hatchet',        'weapon', 'weapon', 15,  8, 0, 1, 0, null,   35, 'One-handed axe weapon.'),
  ('daramanian_axe', 'Daramanian Axe', 'daramanian_axe', 'weapon', 'weapon', 18, 10, 0, 1, 0, null,   50, 'One-handed axe weapon.'),
  ('orcish_axe',     'Orcish Axe',     'orcish_axe',     'weapon', 'weapon', 23, 12, 0, 1, 0, null,   45, 'One-handed axe weapon.'),
  ('battle_axe',     'Battle Axe',     'battle_axe',     'weapon', 'weapon', 25, 10, 0, 1, 0, null,   80, 'Two-handed axe weapon.'),
  ('ripper_lance',   'Ripper Lance',   'ripper_lance',   'weapon', 'weapon', 28,  7, 0, 1, 0, null,   80, 'Two-handed axe weapon.'),
  ('barbarian_axe',  'Barbarian Axe',  'barbarian_axe',  'weapon', 'weapon', 28, 18, 0, 1, 0, null,  185, 'One-handed axe weapon.'),
  ('dwarven_axe',    'Dwarven Axe',    'dwarven_axe',    'weapon', 'weapon', 31, 19, 0, 1, 0, null,   80, 'One-handed axe weapon.'),
  ('knight_axe',     'Knight Axe',     'knight_axe',     'weapon', 'weapon', 33, 21, 0, 1, 0, null, 2000, 'Rare one-handed axe weapon.'),
  ('obsidian_lance', 'Obsidian Lance', 'obsidian_lance', 'weapon', 'weapon', 34, 10, 0, 1, 0, null,   80, 'Two-handed axe weapon.'),
  ('halberd',        'Halberd',        'halberd',        'weapon', 'weapon', 35, 14, 0, 1, 0, null,  310, 'Two-handed axe weapon.'),
  ('double_axe',     'Double Axe',     'double_axe',     'weapon', 'weapon', 35, 12, 0, 1, 0, null,  260, 'Two-handed axe weapon.')
on conflict (id) do update set
  name = excluded.name,
  sprite_key = excluded.sprite_key,
  slot = excluded.slot,
  type = excluded.type,
  atk = excluded.atk,
  def = excluded.def,
  arm = excluded.arm,
  range = excluded.range,
  level_req = excluded.level_req,
  vocation_req = excluded.vocation_req,
  price = excluded.price,
  description = excluded.description;

-- Rare hunting-drop equipment and valuables used by authentic 7.4 hunting spots.
insert into public.items
  (id, name, sprite_key, slot, type, atk, def, arm, range, level_req, vocation_req, price, description) values
  ('wolf_tooth_chain', 'Wolf Tooth Chain', 'wolf_tooth_chain', 'amulet', 'amulet', 0, 0, 0, 0, 0, null, 100, 'A necklace made from sharp wolf teeth.'),
  ('club_ring',        'Club Ring',        'club_ring',        'ring',   'ring',   0, 0, 0, 0, 0, null, 500, 'A ring prized by club fighters.'),
  ('cyclops_trophy',   'Cyclops Trophy',   'cyclops_trophy',   'none',   'trophy', 0, 0, 0, 0, 0, null, 500, 'A trophy taken from a cyclops camp.'),
  ('knight_armor',     'Knight Armor',     'knight_armor',     'armor',  'armor',  0, 0, 12,0, 0, null, 5000, 'Heavy armor worn by Tibian knights.'),
  ('knight_legs',      'Knight Legs',      'knight_legs',      'legs',   'armor',  0, 0,  8,0, 0, null, 5000, 'Heavy plate leggings worn by knights.'),
  ('elvish_bow',       'Elvish Bow',       'elvish_bow',       'weapon', 'distance', 27, 0, 0, 5, 0, null, 2000, 'A finely crafted elven bow.'),
  ('elven_amulet',     'Elven Amulet',     'elven_amulet',     'amulet', 'amulet', 0, 0, 0, 0, 0, null, 500, 'A delicate protective elven charm.'),
  ('amulet_of_loss',   'Amulet of Loss',   'platinum_amulet',  'amulet', 'amulet', 0, 0, 0, 0, 0, null, 50000, 'Must be worn in the amulet slot (not backpack or depot). On hunt death keeps backpack contents; destroys only this equipped copy.'),
  ('elvish_talisman',  'Elvish Talisman',  'elvish_talisman',  'none',   'loot',   0, 0, 0, 0, 0, null, 45, 'A small talisman of elven make.'),
  ('dragon_hammer',    'Dragon Hammer',    'dragon_hammer',    'weapon', 'club', 32, 20, 0, 1, 0, null, 2000, 'A heavy hammer associated with dragons.'),
  ('fire_sword',       'Fire Sword',       'fire_sword',       'weapon', 'sword', 35, 20, 0, 1, 0, null, 4000, 'A sword with a flame-bright edge.'),
  ('tower_shield',     'Tower Shield',     'tower_shield',     'shield', 'shield', 0, 32, 0, 0, 0, null, 8000, 'A massive tower shield.'),
  ('amazon_shield',    'Amazon Shield',    'amazon_shield',    'shield', 'shield', 0, 32, 0, 0, 0, null, 4000, 'A shield carried by amazon warriors.'),
  ('amazon_armor',     'Amazon Armor',     'amazon_armor',     'armor',  'armor',  0, 0, 13,0, 0, null, 8000, 'Rare armor worn by amazon warriors.'),
  ('crown_shield',     'Crown Shield',     'crown_shield',     'shield', 'shield', 0, 32, 0, 0, 0, null, 8000, 'A royal shield with a crown emblem.'),
  ('crown_legs',       'Crown Legs',       'crown_legs',       'legs',   'armor',  0, 0,  8,0, 0, null, 12000, 'Royal plate leggings.'),
  ('might_ring',       'Might Ring',       'might_ring',       'ring',   'ring',   0, 0, 0, 0, 0, null, 5000, 'A ring said to lend strength in battle.')
on conflict (id) do update set
  name = excluded.name,
  sprite_key = excluded.sprite_key,
  slot = excluded.slot,
  type = excluded.type,
  atk = excluded.atk,
  def = excluded.def,
  arm = excluded.arm,
  range = excluded.range,
  level_req = excluded.level_req,
  vocation_req = excluded.vocation_req,
  price = excluded.price,
  description = excluded.description;

-- Tibia 7.4 helmets. Stored as slot 'head'; UI maps this to the helmet equipment slot.
insert into public.items
  (id, name, sprite_key, slot, type, atk, def, arm, range, level_req, vocation_req, price, description) values
  ('leather_helmet',    'Leather Helmet',    'leather_helmet',    'head', 'armor', 0, 0, 1, 0, 0, null,  22, 'A light leather helmet.'),
  ('magic_hat',         'Magic Hat',         'magic_hat',         'head', 'armor', 0, 0, 1, 0, 0, null,   8, 'A simple magical hat.'),
  ('mystic_turban',     'Mystic Turban',     'mystic_turban',     'head', 'armor', 0, 0, 1, 0, 0, null,   9, 'A mystic headwrap.'),
  ('post_officers_hat', 'Post Officers Hat', 'post_officers_hat', 'head', 'armor', 0, 0, 1, 0, 0, null,   7, 'A post officer''s hat.'),
  ('chain_helmet',      'Chain Helmet',      'chain_helmet',      'head', 'armor', 0, 0, 2, 0, 0, null,  42, 'A linked chain helmet.'),
  ('studded_helmet',    'Studded Helmet',    'studded_helmet',    'head', 'armor', 0, 0, 2, 0, 0, null,  25, 'A leather helmet reinforced with studs.'),
  ('wood_cape',         'Wood Cape',         'wood_cape',         'head', 'armor', 0, 0, 2, 0, 0, null,  11, 'A wooden head covering.'),
  ('brass_helmet',      'Brass Helmet',      'brass_helmet',      'head', 'armor', 0, 0, 3, 0, 0, null,  30, 'A sturdy brass helmet.'),
  ('hat_of_the_mad',    'Hat of the Mad',    'hat_of_the_mad',    'head', 'armor', 0, 0, 3, 0, 0, null,   7, 'A strange old hat.'),
  ('legion_helmet',     'Legion Helmet',     'legion_helmet',     'head', 'armor', 0, 0, 4, 0, 0, null,  35, 'A legionnaire''s helmet.'),
  ('viking_helmet',     'Viking Helmet',     'viking_helmet',     'head', 'armor', 0, 0, 4, 0, 0, null,  40, 'A horned viking helmet.'),
  ('iron_helmet',       'Iron Helmet',       'iron_helmet',       'head', 'armor', 0, 0, 5, 0, 0, null, 100, 'A reliable iron helmet.'),
  ('soldier_helmet',    'Soldier Helmet',    'soldier_helmet',    'head', 'armor', 0, 0, 5, 0, 0, null, 150, 'An iron helmet of footsoldiers.'),
  ('dark_helmet',       'Dark Helmet',       'dark_helmet',       'head', 'armor', 0, 0, 6, 0, 0, null, 460, 'A dark steel helmet.'),
  ('dwarven_helmet',    'Dwarven Helmet',    'dwarven_helmet',    'head', 'armor', 0, 0, 6, 0, 0, null, 420, 'A helmet of dwarven make.'),
  ('steel_helmet',      'Steel Helmet',      'steel_helmet',      'head', 'armor', 0, 0, 6, 0, 0, null, 460, 'A solid steel helmet.')
on conflict (id) do update set
  name = excluded.name,
  sprite_key = excluded.sprite_key,
  slot = excluded.slot,
  type = excluded.type,
  atk = excluded.atk,
  def = excluded.def,
  arm = excluded.arm,
  range = excluded.range,
  level_req = excluded.level_req,
  vocation_req = excluded.vocation_req,
  price = excluded.price,
  description = excluded.description;

------------------------------------------------------------
-- Hunt loot equipment / misc (wiki-style drops for retuned spawns)
------------------------------------------------------------
insert into public.items
  (id, name, sprite_key, slot, type, atk, def, arm, range, level_req, vocation_req, price, description) values
  ('sword',               'Sword',               'sword',               'weapon', 'weapon',     14, 12, 0, 1, 0, null,               25, 'A standard one-handed sword.'),
  ('katana',              'Katana',              'katana',              'weapon', 'weapon',     17, 14, 0, 2, 0, null,               85, 'Curved eastern blade.'),
  ('sabre',               'Sabre',               'sabre',               'weapon', 'weapon',     12, 10, 0, 1, 0, null,               25, 'Curved sabre favoured by amazons.'),
  ('mace',                'Mace',                'mace',                'weapon', 'club',       16, 11, 0, 1, 0, 'knight,paladin',   30, 'Heavy blunt mace.'),
  ('morning_star',        'Morning Star',        'morning_star',        'weapon', 'club',       24, 15, 0, 1, 0, 'knight,paladin',  130, 'Spiked morning star.'),
  ('broadsword',          'Broadsword',          'broadsword',          'weapon', 'weapon',     26, 18, 0, 2, 0, 'knight,paladin',   220, 'Heavy broad blade.'),
  ('two_handed_sword',    'Two Handed Sword',    'two_handed_sword',    'weapon', 'weapon',     30, 20, 0, 2, 0, 'knight,paladin',   340, 'Large two-handed sword.'),
  ('serpent_sword',       'Serpent Sword',       'serpent_sword',       'weapon', 'weapon',     28, 18, 0, 1, 0, 'knight,paladin',  1200, 'Sword with serpent crest.'),
  ('copper_shield',       'Copper Shield',       'copper_shield',       'shield', 'shield',      0, 14, 0, 0, 0, 'knight,paladin',    60, 'Copper-bound shield.'),
  ('brass_shield',        'Brass Shield',        'brass_shield',        'shield', 'shield',      0, 16, 0, 0, 0, 'knight,paladin',    80, 'Polished brass shield.'),
  ('battle_shield',       'Battle Shield',       'battle_shield',       'shield', 'shield',      0, 28, 0, 0, 0, 'knight,paladin',   380, 'Heavy shield for melee clashes.'),
  ('plate_shield',        'Plate Shield',        'plate_shield',        'shield', 'shield',      0, 22, 0, 0, 0, 'knight,paladin',   280, 'Iron plate shield.'),
  ('beholder_shield',     'Beholder Shield',     'beholder_shield',     'shield', 'shield',      0, 26, 0, 0, 0, 'knight,paladin',   600, 'Shield patterned after a beholder eye.'),
  ('crossbow',            'Crossbow',            'crossbow',            'weapon', 'distance',   35,  4, 0, 5, 0, 'paladin',           260, 'Mechanical dwarven crossbow.'),
  ('broken_battle_axe',   'Broken Battle Axe',   'broken_battle_axe',   'none',   'loot',        0,  0, 0, 0, 0, null,                 50, 'Snapped axe head — salvage metal.'),
  ('torch_item',          'Torch',               'torch',               'none',   'loot',        0,  0, 0, 0, 0, null,                  2, 'Wooden torch for dark caves.'),
  ('tunica',              'Tunica',              'tunica',              'armor',  'armor',     0,  0,  6, 0, 0, null,               120, 'Colourful cloth tunic.'),
  ('scale_armor',         'Scale Armor',         'scale_armor',         'armor',  'armor',     0,  0,  9, 0, 0, 'knight,paladin',    520, 'Overlapping metal scales.'),
  ('brass_armor',         'Brass Armor',         'brass_armor',         'armor',  'armor',     0,  0,  8, 0, 0, 'knight,paladin',    380, 'Sheet brass armour.'),
  ('brass_legs',          'Brass Legs',          'brass_legs',          'legs',   'armor',     0,  0,  5, 0, 0, 'knight,paladin',    210, 'Brass leggings.'),
  ('protection_amulet',   'Protection Amulet',   'protection_amulet', 'amulet', 'amulet',    0,  0,  0, 0, 0, null,               320, 'Amulet that wards minor blows.'),
  ('life_ring',           'Life Ring',           'life_ring',           'ring',   'ring',      0,  0,  0, 0, 0, null,               450, 'Ring humming with vitality.'),
  ('sword_ring',          'Sword Ring',          'sword_ring',          'ring',   'ring',      0,  0,  0, 0, 0, null,               400, 'Ring etched with sword glyphs.'),
  ('stealth_ring',        'Stealth Ring',        'stealth_ring',        'ring',   'ring',      0,  0,  0, 0, 0, null,               350, 'Shadow-touched ring.'),
  ('warrior_helmet',      'Warrior Helmet',      'warrior_helmet',      'head',   'armor',     0,  0,  8, 0, 0, 'knight,paladin',    920, 'Open-faced warrior helm.'),
  ('crusader_helmet',     'Crusader Helmet',     'crusader_helmet',     'head',   'armor',     0,  0,  9, 0, 0, 'knight,paladin',   2800, 'Heavy crusader visor helm.'),
  ('strange_helmet',      'Strange Helmet',      'strange_helmet',      'head',   'armor',     0,  0,  9, 0, 0, 'knight,paladin',   5200, 'Odd helmet of unknown craft.')
on conflict (id) do update set
  name = excluded.name,
  sprite_key = excluded.sprite_key,
  slot = excluded.slot,
  type = excluded.type,
  atk = excluded.atk,
  def = excluded.def,
  arm = excluded.arm,
  range = excluded.range,
  level_req = excluded.level_req,
  vocation_req = excluded.vocation_req,
  price = excluded.price,
  description = excluded.description;

------------------------------------------------------------
-- Seed monsters (Tibia 7.4 stats, close to canonical wiki values)
------------------------------------------------------------
insert into public.monsters (id, name, hp, exp, attack, defense, armor, element, speed) values
  -- low level
  ('rotworm',          'Rotworm',           65,   40,  25,  4,  3, 'physical', 95),
  ('cave_rat',         'Cave Rat',          25,   12,  10,  2,  0, 'physical', 110),
  ('rat',              'Rat',               20,   5,   8,   2,  0, 'physical', 90),
  ('snake',            'Snake',             25,   15,  18,  3,  0, 'physical', 90),
  ('spider',           'Spider',            20,   12,  15,  2,  0, 'physical', 100),
  -- mid low
  ('orc',              'Orc',               25,   25,  22,  4,  3, 'physical', 110),
  ('orc_warrior',      'Orc Warrior',       125,  50,  40,  10, 8, 'physical', 110),
  ('orc_berserker',    'Orc Berserker',     210,  195, 70,  15, 12,'physical', 115),
  ('orc_leader',       'Orc Leader',        265,  215, 85,  20, 15,'physical', 120),
  -- amazons
  ('amazon',           'Amazon',            110,  60,  35,  10, 8, 'physical', 105),
  ('valkyrie',         'Valkyrie',          195,  90,  55,  20, 12,'physical', 110),
  -- dwarves
  ('dwarf',            'Dwarf',             100,  50,  35,  15, 14,'physical', 90),
  ('dwarf_soldier',    'Dwarf Soldier',     130,  75,  50,  20, 16,'physical', 95),
  ('dwarf_guard',      'Dwarf Guard',       200,  165, 70,  25, 22,'physical', 100),
  -- cyclops
  ('cyclops',          'Cyclops',           260,  150, 65,  20, 16,'physical', 95),
  ('cyclops_smith',    'Cyclops Smith',     290,  170, 75,  25, 18,'physical', 95),
  -- spiders
  ('tarantula',        'Tarantula',         120,  80,  45,  15, 10,'physical', 110),
  ('giant_spider',     'Giant Spider',      1300, 900, 110, 35, 28,'physical', 100),
  -- high level
  ('hero',             'Hero',              500,  700, 100, 35, 28,'physical', 105),
  ('dragon',           'Dragon',            1000, 700, 110, 25, 25,'fire',     90),
  ('dragon_lord',      'Dragon Lord',       1900, 2100,180, 45, 35,'fire',     95),
  ('demon',            'Demon',             8200, 6000,300, 60, 40,'fire',     100),
  ('slime',            'Slime',             100,  40,  20,  5,  0, 'physical', 75),
  ('goblin',           'Goblin',            25,   15,  10,  2,  2, 'physical', 105),
  ('troll',            'Troll',             90,   45,  30,  8,  0, 'physical', 85),
  ('swamp_troll',      'Swamp Troll',       40,   24,  22,  5,  3, 'physical', 95),
  -- old Tibia 7.4 spawn additions
  ('larva',            'Larva',             70,   44,  28,  8,  4, 'physical', 100),
  ('elf',              'Elf',               100,  42,  26,  12, 6, 'physical', 105),
  ('elf_scout',        'Elf Scout',         160,  75,  44,  16, 10,'physical', 115),
  ('elf_arcanist',     'Elf Arcanist',      220,  175, 70,  18, 12,'energy',   105),
  ('orc_spearman',     'Orc Spearman',      105,  38,  34,  12, 8, 'physical', 105),
  ('orc_shaman',       'Orc Shaman',        115,  110, 54,  10, 8, 'energy',   95),
  ('skeleton',         'Skeleton',           50,  35,  22,   5, 4, 'physical', 95),
  ('ghoul',            'Ghoul',             100,  85,  42,  10, 8, 'physical', 90),
  ('poison_spider',    'Poison Spider',      26,  22,  18,   4, 2, 'physical', 105),
  ('fire_devil',       'Fire Devil',        200, 160,  65,  18, 12,'fire',     100),
  ('beholder',         'Beholder',          260, 280,  78,  22, 15,'energy',   95),
  ('minotaur',         'Minotaur',          185, 110,  52,  18, 14,'physical', 95),
  ('minotaur_archer',  'Minotaur Archer',   160,  95,  48,  15, 12,'physical', 105),
  ('minotaur_guard',   'Minotaur Guard',    345, 210,  72,  28, 22,'physical', 90),
  ('minotaur_mage',    'Minotaur Mage',     155, 150,  62,  18, 10,'energy',   95)
on conflict (id) do update set
  name = excluded.name, hp = excluded.hp, exp = excluded.exp,
  attack = excluded.attack, defense = excluded.defense, armor = excluded.armor,
  element = excluded.element, speed = excluded.speed;

------------------------------------------------------------
-- Seed loot tables. Numbers are 7.4 wiki-ish drop chances.
------------------------------------------------------------
-- Remove deleted/retuned loot from existing installs before the idempotent seed
-- below; omitted rows would otherwise remain from older schema versions.
delete from public.monster_loot
 where item_id in ('worm', 'bone')
    or (item_id = 'meat'
        and monster_id not in ('rotworm', 'cave_rat', 'rat', 'troll', 'swamp_troll', 'larva'));

insert into public.monster_loot (monster_id, item_id, chance, min_amount, max_amount) values
  ('rotworm',       'meat',           0.0700, 1, 1),
  ('rotworm',       'rope',           0.0080, 1, 1),
  ('cave_rat',      'meat',           0.0400, 1, 1),
  ('rat',           'meat',           0.0300, 1, 1),
  ('orc',           'orc_tooth',      0.0700, 1, 1),
  ('orc_warrior',   'axe',            0.0400, 1, 1),
  ('orc_warrior',   'orc_tooth',      0.1400, 1, 1),
  ('orc_berserker', 'orc_tooth',      0.2200, 1, 1),
  ('orc_berserker', 'double_axe',     0.0250, 1, 1),
  ('orc_leader',    'royal_helmet',   0.0010, 1, 1),
  ('orc_leader',    'double_axe',     0.0500, 1, 1),
  ('orc_leader',    'orc_tooth',      0.3000, 1, 1),
  ('amazon',        'axe',            0.0175, 1, 1),
  ('valkyrie',      'double_axe',     0.0025, 1, 1),
  ('valkyrie',      'crown_helmet',   0.0010, 1, 1),
  ('dwarf',         'axe',            0.0500, 1, 1),
  ('dwarf_soldier', 'axe',            0.0700, 1, 1),
  ('dwarf_soldier', 'gold_ring',      0.0150, 1, 1),
  ('dwarf_guard',   'crown_helmet',   0.0080, 1, 1),
  ('dwarf_guard',   'small_diamond',  0.0150, 1, 1),
  ('cyclops',       'crown_helmet',   0.0070, 1, 1),
  ('cyclops',       'double_axe',     0.0090, 1, 1),
  ('cyclops_smith', 'crown_armor',    0.0020, 1, 1),
  ('cyclops_smith', 'double_axe',     0.0150, 1, 1),
  ('tarantula',     'tarantula_egg',  0.0500, 1, 1),
  ('tarantula',     'platinum_amulet',0.0040, 1, 1),
  ('giant_spider',  'platinum_amulet',0.0250, 1, 1),
  ('giant_spider',  'small_diamond',  0.0150, 1, 1),
  ('hero',          'crown_armor',    0.0080, 1, 1),
  ('hero',          'small_diamond',  0.0250, 1, 1),
  ('hero',          'platinum_amulet',0.0150, 1, 1),
  ('dragon',        'dragon_ham',     0.5000, 1, 2),
  ('dragon',        'dragon_shield',  0.0080, 1, 1),
  ('dragon',        'small_diamond',  0.0150, 1, 1),
  ('dragon_lord',   'dragon_ham',     0.6000, 1, 3),
  ('dragon_lord',   'dragon_scale_mail',0.0050, 1, 1),
  ('dragon_lord',   'royal_helmet',   0.0030, 1, 1),
  ('dragon_lord',   'small_diamond',  0.0500, 1, 2),
  ('demon',         'royal_helmet',   0.0150, 1, 1),
  ('demon',         'dragon_scale_mail',0.0080, 1, 1),
  ('demon',         'small_diamond',  0.0500, 1, 3),
  ('demon',         'blank_rune',     0.0200, 1, 2),
  ('dragon_lord',   'blank_rune',     0.0120, 1, 2),
  ('hero',          'blank_rune',     0.0080, 1, 1),
  ('troll',         'meat',           0.0800, 1, 1),
  ('troll',         'orc_tooth',      0.1200, 1, 1),
  ('swamp_troll',   'meat',           0.0500, 1, 1),
  ('larva',         'meat',           0.0600, 1, 1),
  ('elf',           'ham',            0.1800, 1, 1),
  ('elf',           'gold_ring',      0.0060, 1, 1),
  ('elf_scout',     'ham',            0.2500, 1, 1),
  ('elf_scout',     'rope',           0.0150, 1, 1),
  ('elf_scout',     'gold_ring',      0.0120, 1, 1),
  ('elf_arcanist',  'blank_rune',     0.0200, 1, 1),
  ('elf_arcanist',  'small_diamond',  0.0080, 1, 1),
  ('orc_spearman',  'orc_tooth',      0.1000, 1, 1),
  ('orc_shaman',    'orc_tooth',      0.1600, 1, 1),
  ('orc_shaman',    'blank_rune',     0.0120, 1, 1)
on conflict (monster_id, item_id) do update set
  chance = excluded.chance,
  min_amount = excluded.min_amount,
  max_amount = excluded.max_amount;

------------------------------------------------------------
-- Seed hunting places (Tibia 7.4 era classics)
------------------------------------------------------------
delete from public.hunting_places where id in ('bear_caves_carlin', 'thais_cyclops_sternum', 'thais_orc_fortress_near');

insert into public.hunting_places (id, name, description, recommended_min_level, recommended_max_level, recommended_vocations, base_exp_per_hour, danger_level, background_class, sort_order, loot_gold_min, loot_gold_max) values
  ('rotworm_caves', 'Rotworm Caves (Carlin)',
    'Twisting tunnels packed with rotworms and the odd cave rat. The classic low-level grind — slow but profitable.',
    8, 30, null, 15000, 1, 'bg-amber-950/40', 10, 0, 80),
  ('amazon_tower_carlin', 'Amazon Tower (Carlin)',
    'Wooden platforms and rope bridges above the plains. Huntresses rain spears from above — watch your step.',
    12, 35, 'knight,paladin', 17500, 2, 'bg-rose-900/35', 12, 0, 120),
  ('ghostlands_carlin', 'GhostLand (Carlin)',
    'Foggy moors north of Carlin where vermin crawl between tombstones — shallow graves yield modest coin; deeper fog hides richer salvage.',
    8, 20, 'sorcerer,druid', 11000, 1, 'bg-slate-900/50', 14, 0, 300),
  ('femor_hills_carlin', 'Femor Hills (Carlin)',
    'Rolling green hills patrolled by outlaws and beasts. Open ground favours distance weapons and quick feet.',
    15, 35, null, 19500, 2, 'bg-emerald-950/30', 16, 0, 100),
  ('ancient_temple_thais', 'Ancient Temple – Easy (Thais)',
    'Upper sandstone halls: trolls, orcs and walking dead — starter chaos before the temple depths.',
    8, 15, null, 14000, 1, 'bg-amber-900/35', 38, 0, 800),
  ('ancient_temple_thais_medium', 'Ancient Temple – Medium (Thais)',
    'Mid halls infested with fire devils, eye tyrants, cyclopes and horned bull-men.',
    15, 30, null, 26000, 3, 'bg-amber-800/35', 39, 0, 120),
  ('ancient_temple_thais_hard', 'Ancient Temple – Dragon Halls (Thais)',
    'Deepest halls where adult dragons guard molten chambers — level 35+ only.',
    35, 90, 'knight,paladin,sorcerer,druid', 72000, 5, 'bg-orange-950/45', 40, 0, 45),
  ('cyclops_sternum_thais', 'Cyclops Camp (Mount Sternum)',
    'Rocky slopes east of Thais where one-eyed raiders tend their bonfires. Steel and timing beat brute strength.',
    20, 45, 'knight,paladin', 29000, 3, 'bg-stone-800/40', 41, 0, 100),
  ('orc_fortress', 'Orc Fortress (Venore)',
    'Stone corridors beneath Venore swamp — seasoned greenskins stack loot from wars long past.',
    40, 90, null, 40000, 4, 'bg-emerald-950/40', 69, 0, 120),
  ('troll_caves_thais', 'Troll Cave (Thais)',
    'Slime-slick tunnels where clubs rule — mostly trolls guarding scraps.',
    10, 28, 'knight,paladin', 16500, 1, 'bg-lime-950/25', 42, 0, 10),
  ('small_dragon_thais', 'Small Dragon Lair (Thais)',
    'Volcanic pocket north of Thais — young dragons without lesser filler spawns.',
    40, 70, 'paladin,sorcerer,druid', 52000, 4, 'bg-orange-950/40', 43, 0, 45),
  ('amazon_camp', 'Amazon Camp (Venore)',
    'Tents and totems hidden in the swamp. Steady stream of amazons and valkyries — great gold for paladins.',
    20, 45, null, 22000, 2, 'bg-rose-950/40', 70, null, null),
  ('swamp_trolls_venore', 'Swamp Trolls (Venore)',
    'Murky shallows where green skins ambush from the reeds. Slow kills but steady profit for patient hunters.',
    10, 28, 'knight,paladin', 16000, 1, 'bg-teal-950/35', 72, null, null),
  ('crocodile_hunt_venore', 'Crocodile Hunt (Venore)',
    'Mangrove roots hide scaled predators. Keep moving — one slip and the swamp claims another trophy.',
    18, 40, 'paladin,sorcerer,druid', 24000, 2, 'bg-cyan-950/30', 74, null, null),
  ('venore_dragon_cave', 'Venore Dragon Cave',
    'Sulphur-stained caverns beneath the swamp city. True dragons roost here — loot is worth the scorched armour.',
    45, 75, 'paladin,sorcerer,druid', 58000, 4, 'bg-red-950/45', 76, null, null),
  ('elf_scout_venore', 'Elf Scout Camp (Venore)',
    'Elven outriders in the deep forest. Fast skirmishes and sharp arrows — honour the green banner or flee.',
    25, 50, 'paladin,sorcerer,druid', 31000, 3, 'bg-green-950/35', 78, null, null),
  ('shadowthorn_venore', 'Shadowthorn (Venore)',
    'Thorn-choked paths where giant spiders string webs between the trees. Poison and patience win the day.',
    22, 45, 'knight,paladin,sorcerer,druid', 27000, 3, 'bg-violet-950/40', 80, null, null),
  ('slime_cave_abd', 'Slime Cave (Ab''Dendriel)',
    'Gelatinous floors and dripping walls. The elves sealed this breach — slimes still ooze through the cracks.',
    10, 28, 'sorcerer,druid', 14000, 1, 'bg-lime-900/30', 100, null, null),
  ('elvenbane_abd', 'Elvenbane (Ab''Dendriel)',
    'Blood-soaked ruins where heroes clash with elven kin. Only the bold claim the banners of the fallen.',
    45, 70, null, 52000, 4, 'bg-red-900/35', 102, null, null),
  ('bug_caves_abd', 'Bug Caves (Ab''Dendriel)',
    'Chittering tunnels beneath the elven city. Rotworms and spiders breed unchecked — good for young mages.',
    8, 30, 'sorcerer,druid', 15500, 1, 'bg-amber-900/35', 104, null, null),
  ('femor_hills_abd', 'Femor Hills (Ab''Dendriel)',
    'The same windswept ridge as Carlin''s side — outlaws do not care which kingdom claims the grass.',
    15, 35, null, 19500, 2, 'bg-emerald-950/30', 106, null, null),
  ('edron_troll_cave', 'Edron Troll Cave',
    'Cold stone under the academy isle. Trolls and orcs brawl for scraps — step between them at your peril.',
    18, 40, 'knight,paladin', 22500, 2, 'bg-zinc-900/40', 120, null, null),
  ('edron_orc_cave', 'Edron Orc Cave',
    'Green skins dug too deep beneath Edron. Warlords bark orders while warriors sharpen rusted blades.',
    25, 50, null, 30000, 3, 'bg-emerald-950/35', 122, null, null),
  ('cyclops_camp', 'Cyclopolis (Edron)',
    'Vast cyclops city carved from living rock. Bonfires and old campfires line the halls — one eye sees all.',
    25, 50, 'knight,paladin', 30000, 3, 'bg-stone-800/40', 124, null, null),
  ('hero_cave', 'Hero Cave (Edron)',
    'A sealed crypt patrolled by Heroes. High exp per kill but punishing without solid gear.',
    50, 80, null, 65000, 4, 'bg-indigo-950/40', 126, null, null),
  ('dragon_lair_edron', 'Dragon Lair (Edron)',
    'Scorched cliffs near the castle where red dragons sun themselves on gold. The air shimmers with heat.',
    40, 70, null, 56000, 4, 'bg-red-950/40', 128, null, null),
  ('goblin_cave_edron', 'Goblin Cave (Edron)',
    'Narrow cracks infested with goblins and vermin. Entry-level chaos — perfect for sharpening reflexes.',
    8, 22, null, 13000, 1, 'bg-neutral-900/40', 130, null, null),
  ('dwarf_mines', 'Dwarven Mines (Kazordoon)',
    'Deep tunnels of clinking pickaxes. Heavy-armored dwarves favor knights and paladins.',
    15, 40, 'knight,paladin', 20000, 2, 'bg-slate-800/40', 140, null, null),
  ('tarantula_caves', 'Tarantula Caves (Port Hope)',
    'Webbed corridors crawling with tarantulas. Casters thrive thanks to area spells.',
    20, 40, 'sorcerer,druid', 26000, 2, 'bg-violet-950/40', 150, null, null),
  ('dragon_lair', 'Dragon Lair (Kazordoon)',
    'Smouldering chambers where dragons nest. Risky for melee, lucrative for groups.',
    40, 70, null, 55000, 4, 'bg-red-950/40', 160, null, null),
  ('dragon_lord_lair', 'Dragon Lord Lair (Pits of Inferno)',
    'Endgame dragon nest. Massive XP, shredding fire breath. Casters & paladins only.',
    70, 999, 'paladin,sorcerer,druid', 110000, 5, 'bg-red-900/50', 170, null, null),
  ('demon_room', 'Demon Room',
    'A single demon paces in a sealed room. Endgame solo target — only the strongest survive.',
    100, 999, null, 160000, 5, 'bg-fuchsia-950/50', 180, null, null),
  ('thais_troll_rotworms', 'Thais Troll Caves / Rotworms',
    'Safe starter tunnels under Thais: trolls, rotworms, rats and enough torchlight to learn the rhythm of 7.4 hunting.',
    8, 20, null, 12000, 1, 'bg-amber-950/35', 41, null, null),
  ('venore_rotworms_swamp_trolls', 'Venore Rotworm Caves / Swamp Trolls',
    'Damp Venore starter caves where swamp trolls and rotworms provide safe profit for new characters.',
    8, 25, null, 15000, 1, 'bg-teal-950/35', 71, null, null),
  ('venore_shadowthorn_elves', 'Shadowthorn Elves',
    'Elven ruins outside Venore. Archers and arcanists reward good distance fighting and careful positioning.',
    25, 45, 'paladin', 30000, 3, 'bg-green-950/35', 79, null, null),
  ('venore_dragon_lair_vdl', 'Venore Dragon Lair (VDL)',
    'The old swamp dragon lair: dangerous fire waves, heavy loot, and a real test for level 45 characters.',
    45, 80, 'knight', 62000, 4, 'bg-red-950/45', 81, null, null),
  ('venore_orc_fortress_deep', 'Orc Fortress (deep)',
    'Deep orc fortress halls with denser leaders, shamans and berserkers. Stable mid-level hunting with steady loot.',
    50, 100, null, 78000, 4, 'bg-emerald-950/45', 82, null, null),
  ('carlin_amazon_camp', 'Carlin Amazon Camp',
    'A compact amazon camp near Carlin. Good spear and distance practice with modest but reliable loot.',
    15, 30, 'paladin,sorcerer,druid', 23000, 2, 'bg-rose-950/40', 11, null, null),
  ('carlin_dragon_lair', 'Carlin Dragon Lair',
    'Carlin-side dragon rooms for disciplined knights and paladins. Risky, profitable, and unforgiving.',
    50, 80, 'knight,paladin', 64000, 4, 'bg-red-950/40', 19, null, null),
  ('fibula_dragon_lair', 'Fibula Dragon Lair',
    'Fibula dragon chambers with good spawn density and classic lootbag routes back to depot.',
    55, 90, 'knight,paladin', 70000, 4, 'bg-red-900/45', 20, null, null),
  ('edron_troll_cave_classic', 'Edron Troll Cave',
    'Very safe Edron cave for low-level adventurers, mostly trolls with a few rotworms in side tunnels.',
    10, 25, null, 12500, 1, 'bg-zinc-900/40', 121, null, null),
  ('edron_rotworms_cyclops', 'Edron Rotworms / Cyclops',
    'Transition caves around Edron where rotworms give way to cyclops as the route gets deeper.',
    15, 35, 'knight', 28000, 2, 'bg-stone-900/40', 123, null, null),
  ('edron_dragon_lair_edl', 'Edron Dragon Lair (EDL)',
    'The classic Edron Dragon Lair: solid experience, good dragon ham, and enough danger to punish weak gear.',
    40, 75, 'knight,paladin', 58000, 4, 'bg-red-950/40', 129, null, null),
  ('edron_hero_cave_classic', 'Hero Cave (Edron)',
    'Edron hero cave for experienced knights. Fewer kills per hour, but each fight matters.',
    60, 90, 'knight', 72000, 4, 'bg-indigo-950/40', 131, null, null),
  ('darashia_rotworm_caves', 'Darashia Rotworm Caves',
    'Desert rotworm caves with excellent beginner gold and easy access from Darashia.',
    8, 25, null, 14000, 1, 'bg-yellow-950/35', 200, null, null),
  ('darashia_larva_caves', 'Larva Caves (near Darashia)',
    'Sandy larva caves near Darashia. Great melee practice and classic low-level profit.',
    15, 30, 'knight,paladin', 22000, 2, 'bg-orange-950/35', 202, null, null),
  ('darashia_dragon_lair', 'Darashia Dragon Lair',
    'Darashia dragons in hot desert caves. Popular, dangerous and profitable for prepared hunters.',
    40, 75, 'knight,paladin', 60000, 4, 'bg-red-950/45', 204, null, null)
on conflict (id) do update set
  name = excluded.name,
  description = excluded.description,
  recommended_min_level = excluded.recommended_min_level,
  recommended_max_level = excluded.recommended_max_level,
  recommended_vocations = excluded.recommended_vocations,
  base_exp_per_hour = excluded.base_exp_per_hour,
  danger_level = excluded.danger_level,
  background_class = excluded.background_class,
  sort_order = excluded.sort_order,
  loot_gold_min = excluded.loot_gold_min,
  loot_gold_max = excluded.loot_gold_max;

------------------------------------------------------------
-- Wire monsters into hunting places (with spawn weights).
------------------------------------------------------------
insert into public.hunting_place_monsters (place_id, monster_id, weight) values
  ('rotworm_caves', 'rotworm', 7),
  ('rotworm_caves', 'cave_rat', 3),
  ('rotworm_caves', 'rat', 2),
  ('amazon_tower_carlin', 'amazon', 6),
  ('amazon_tower_carlin', 'valkyrie', 3),
  ('ghostlands_carlin', 'rat', 4),
  ('ghostlands_carlin', 'cave_rat', 3),
  ('ghostlands_carlin', 'spider', 2),
  ('ghostlands_carlin', 'snake', 2),
  ('femor_hills_carlin', 'amazon', 5),
  ('femor_hills_carlin', 'valkyrie', 3),
  ('femor_hills_carlin', 'spider', 2),
  ('femor_hills_carlin', 'orc', 2),
  ('ancient_temple_thais', 'troll', 3),
  ('ancient_temple_thais', 'orc', 3),
  ('ancient_temple_thais', 'skeleton', 3),
  ('ancient_temple_thais', 'rotworm', 3),
  ('ancient_temple_thais', 'poison_spider', 3),
  ('ancient_temple_thais', 'ghoul', 3),
  ('ancient_temple_thais_medium', 'fire_devil', 3),
  ('ancient_temple_thais_medium', 'beholder', 3),
  ('ancient_temple_thais_medium', 'cyclops', 4),
  ('ancient_temple_thais_medium', 'cyclops_smith', 2),
  ('ancient_temple_thais_medium', 'minotaur', 3),
  ('ancient_temple_thais_medium', 'minotaur_archer', 3),
  ('ancient_temple_thais_medium', 'minotaur_guard', 2),
  ('ancient_temple_thais_medium', 'minotaur_mage', 2),
  ('ancient_temple_thais_hard', 'dragon', 5),
  ('ancient_temple_thais_hard', 'dragon_lord', 2),
  ('cyclops_sternum_thais', 'cyclops', 6),
  ('cyclops_sternum_thais', 'cyclops_smith', 2),
  ('orc_fortress', 'orc_warrior', 4),
  ('orc_fortress', 'orc_berserker', 4),
  ('orc_fortress', 'orc_leader', 2),
  ('orc_fortress', 'orc', 3),
  ('orc_fortress', 'orc_spearman', 3),
  ('orc_fortress', 'orc_shaman', 2),
  ('troll_caves_thais', 'troll', 10),
  ('small_dragon_thais', 'dragon', 6),
  ('small_dragon_thais', 'dragon_lord', 3),
  ('amazon_camp', 'amazon', 6),
  ('amazon_camp', 'valkyrie', 3),
  ('swamp_trolls_venore', 'swamp_troll', 6),
  ('swamp_trolls_venore', 'orc', 3),
  ('swamp_trolls_venore', 'snake', 2),
  ('crocodile_hunt_venore', 'snake', 5),
  ('crocodile_hunt_venore', 'tarantula', 4),
  ('crocodile_hunt_venore', 'spider', 2),
  ('venore_dragon_cave', 'dragon', 4),
  ('venore_dragon_cave', 'dragon_lord', 2),
  ('elf_scout_venore', 'amazon', 5),
  ('elf_scout_venore', 'valkyrie', 4),
  ('shadowthorn_venore', 'spider', 4),
  ('shadowthorn_venore', 'tarantula', 4),
  ('shadowthorn_venore', 'giant_spider', 1),
  ('slime_cave_abd', 'slime', 5),
  ('slime_cave_abd', 'rotworm', 3),
  ('slime_cave_abd', 'cave_rat', 2),
  ('elvenbane_abd', 'hero', 4),
  ('elvenbane_abd', 'valkyrie', 3),
  ('elvenbane_abd', 'amazon', 2),
  ('bug_caves_abd', 'spider', 5),
  ('bug_caves_abd', 'rotworm', 3),
  ('bug_caves_abd', 'tarantula', 2),
  ('femor_hills_abd', 'amazon', 5),
  ('femor_hills_abd', 'valkyrie', 3),
  ('femor_hills_abd', 'spider', 2),
  ('femor_hills_abd', 'orc', 2),
  ('edron_troll_cave', 'troll', 4),
  ('edron_troll_cave', 'orc_warrior', 3),
  ('edron_troll_cave', 'orc_berserker', 2),
  ('edron_orc_cave', 'orc', 5),
  ('edron_orc_cave', 'orc_warrior', 3),
  ('edron_orc_cave', 'orc_berserker', 2),
  ('edron_orc_cave', 'orc_leader', 1),
  ('cyclops_camp', 'cyclops', 5),
  ('cyclops_camp', 'cyclops_smith', 2),
  ('cyclops_camp', 'giant_spider', 1),
  ('hero_cave', 'hero', 8),
  ('hero_cave', 'giant_spider', 1),
  ('dragon_lair_edron', 'dragon', 6),
  ('dragon_lair_edron', 'dragon_lord', 2),
  ('goblin_cave_edron', 'goblin', 5),
  ('goblin_cave_edron', 'rat', 3),
  ('goblin_cave_edron', 'cave_rat', 2),
  ('dwarf_mines', 'dwarf', 5),
  ('dwarf_mines', 'dwarf_soldier', 3),
  ('dwarf_mines', 'dwarf_guard', 1),
  ('tarantula_caves', 'tarantula', 6),
  ('tarantula_caves', 'spider', 3),
  ('tarantula_caves', 'snake', 2),
  ('dragon_lair', 'dragon', 6),
  ('dragon_lair', 'cyclops', 2),
  ('dragon_lord_lair', 'dragon_lord', 5),
  ('dragon_lord_lair', 'dragon', 3),
  ('demon_room', 'demon', 1),
  ('thais_troll_rotworms', 'rotworm', 6),
  ('thais_troll_rotworms', 'troll', 3),
  ('thais_troll_rotworms', 'cave_rat', 2),
  ('thais_troll_rotworms', 'rat', 1),
  ('venore_rotworms_swamp_trolls', 'rotworm', 5),
  ('venore_rotworms_swamp_trolls', 'swamp_troll', 5),
  ('venore_rotworms_swamp_trolls', 'snake', 2),
  ('venore_rotworms_swamp_trolls', 'cave_rat', 1),
  ('venore_shadowthorn_elves', 'elf', 6),
  ('venore_shadowthorn_elves', 'elf_scout', 4),
  ('venore_shadowthorn_elves', 'elf_arcanist', 1),
  ('venore_shadowthorn_elves', 'spider', 2),
  ('venore_dragon_lair_vdl', 'dragon', 8),
  ('venore_dragon_lair_vdl', 'dragon_lord', 1),
  ('venore_orc_fortress_deep', 'orc_warrior', 4),
  ('venore_orc_fortress_deep', 'orc_berserker', 4),
  ('venore_orc_fortress_deep', 'orc_shaman', 3),
  ('venore_orc_fortress_deep', 'orc_leader', 2),
  ('venore_orc_fortress_deep', 'orc_spearman', 2),
  ('carlin_amazon_camp', 'amazon', 7),
  ('carlin_amazon_camp', 'valkyrie', 2),
  ('carlin_amazon_camp', 'elf_scout', 1),
  ('carlin_dragon_lair', 'dragon', 7),
  ('carlin_dragon_lair', 'cyclops', 2),
  ('carlin_dragon_lair', 'dragon_lord', 1),
  ('fibula_dragon_lair', 'dragon', 8),
  ('fibula_dragon_lair', 'dragon_lord', 1),
  ('fibula_dragon_lair', 'giant_spider', 1),
  ('edron_troll_cave_classic', 'troll', 6),
  ('edron_troll_cave_classic', 'rotworm', 3),
  ('edron_troll_cave_classic', 'orc', 1),
  ('edron_rotworms_cyclops', 'rotworm', 5),
  ('edron_rotworms_cyclops', 'cyclops', 3),
  ('edron_rotworms_cyclops', 'cyclops_smith', 1),
  ('edron_dragon_lair_edl', 'dragon', 7),
  ('edron_dragon_lair_edl', 'dragon_lord', 1),
  ('edron_hero_cave_classic', 'hero', 7),
  ('edron_hero_cave_classic', 'orc_leader', 2),
  ('edron_hero_cave_classic', 'giant_spider', 1),
  ('darashia_rotworm_caves', 'rotworm', 7),
  ('darashia_rotworm_caves', 'cave_rat', 2),
  ('darashia_rotworm_caves', 'larva', 2),
  ('darashia_larva_caves', 'larva', 8),
  ('darashia_larva_caves', 'rotworm', 2),
  ('darashia_larva_caves', 'cave_rat', 1),
  ('darashia_dragon_lair', 'dragon', 7),
  ('darashia_dragon_lair', 'dragon_lord', 1),
  ('darashia_dragon_lair', 'larva', 2)
on conflict (place_id, monster_id) do update set weight = excluded.weight;

------------------------------------------------------------
-- Authentic 7.4 rare drops by hunting spot.
------------------------------------------------------------
delete from public.hunting_place_rare_loot where place_id in (
  'rotworm_caves','amazon_tower_carlin','ghostlands_carlin','femor_hills_carlin',
  'ancient_temple_thais','ancient_temple_thais_medium','ancient_temple_thais_hard',
  'cyclops_sternum_thais','orc_fortress','troll_caves_thais','small_dragon_thais'
);

insert into public.hunting_place_rare_loot
  (place_id, monster_id, item_id, chance, min_amount, max_amount) values
  ('rotworm_caves','rotworm','meat',0.10000,1,2),
  ('rotworm_caves','rotworm','ham',0.01500,1,3),
  ('rotworm_caves','rotworm','copper_shield',0.01500,1,1),
  ('rotworm_caves','rotworm','legion_helmet',0.01500,1,1),
  ('rotworm_caves','rotworm','mace',0.01500,1,1),
  ('rotworm_caves','rotworm','sword',0.01500,1,1),
  ('rotworm_caves','rotworm','katana',0.00300,1,1),
  ('rotworm_caves','cave_rat','meat',0.06000,1,2),
  ('rotworm_caves','rat','meat',0.05000,1,2),

  ('amazon_tower_carlin','amazon','brown_bread',0.10000,1,1),
  ('amazon_tower_carlin','amazon','leather_armor',0.10000,1,1),
  ('amazon_tower_carlin','amazon','sabre',0.10000,1,1),
  ('amazon_tower_carlin','amazon','meat',0.08000,1,3),
  ('amazon_tower_carlin','amazon','chain_armor',0.04000,1,1),
  ('amazon_tower_carlin','amazon','apple_food',0.04000,1,2),
  ('amazon_tower_carlin','amazon','chain_helmet',0.01500,1,1),
  ('amazon_tower_carlin','amazon','plate_armor',0.01500,1,1),
  ('amazon_tower_carlin','amazon','protection_amulet',0.01500,1,1),
  ('amazon_tower_carlin','amazon','tunica',0.01500,1,1),
  ('amazon_tower_carlin','amazon','double_axe',0.00300,1,1),
  ('amazon_tower_carlin','amazon','small_diamond',0.00300,1,1),
  ('amazon_tower_carlin','valkyrie','brown_bread',0.10000,1,1),
  ('amazon_tower_carlin','valkyrie','leather_armor',0.10000,1,1),
  ('amazon_tower_carlin','valkyrie','sabre',0.10000,1,1),
  ('amazon_tower_carlin','valkyrie','meat',0.08000,1,3),
  ('amazon_tower_carlin','valkyrie','chain_armor',0.04500,1,1),
  ('amazon_tower_carlin','valkyrie','apple_food',0.04500,1,2),
  ('amazon_tower_carlin','valkyrie','chain_helmet',0.01800,1,1),
  ('amazon_tower_carlin','valkyrie','plate_armor',0.01800,1,1),
  ('amazon_tower_carlin','valkyrie','protection_amulet',0.01800,1,1),
  ('amazon_tower_carlin','valkyrie','tunica',0.01800,1,1),
  ('amazon_tower_carlin','valkyrie','double_axe',0.00400,1,1),
  ('amazon_tower_carlin','valkyrie','small_diamond',0.00400,1,1),

  ('ghostlands_carlin','rat','hatchet',0.10000,1,1),
  ('ghostlands_carlin','rat','torch_item',0.10000,1,1),
  ('ghostlands_carlin','rat','brass_shield',0.04000,1,1),
  ('ghostlands_carlin','rat','mace',0.04000,1,1),
  ('ghostlands_carlin','rat','viking_helmet',0.04000,1,1),
  ('ghostlands_carlin','rat','sword',0.01500,1,1),
  ('ghostlands_carlin','rat','brass_helmet',0.04000,1,1),
  ('ghostlands_carlin','rat','scale_armor',0.01500,1,1),
  ('ghostlands_carlin','rat','life_ring',0.00300,1,1),
  ('ghostlands_carlin','cave_rat','hatchet',0.09000,1,1),
  ('ghostlands_carlin','cave_rat','torch_item',0.09000,1,1),
  ('ghostlands_carlin','cave_rat','brass_shield',0.03500,1,1),
  ('ghostlands_carlin','cave_rat','scale_armor',0.01500,1,1),
  ('ghostlands_carlin','spider','hatchet',0.08000,1,1),
  ('ghostlands_carlin','spider','torch_item',0.08000,1,1),
  ('ghostlands_carlin','snake','torch_item',0.07000,1,1),

  ('femor_hills_carlin','amazon','meat',0.10000,1,1),
  ('femor_hills_carlin','amazon','ham',0.04000,1,2),
  ('femor_hills_carlin','amazon','battle_shield',0.01500,1,1),
  ('femor_hills_carlin','amazon','club_ring',0.01500,1,1),
  ('femor_hills_carlin','amazon','dark_helmet',0.01500,1,1),
  ('femor_hills_carlin','amazon','halberd',0.01500,1,1),
  ('femor_hills_carlin','amazon','plate_shield',0.01500,1,1),
  ('femor_hills_carlin','valkyrie','meat',0.10000,1,1),
  ('femor_hills_carlin','valkyrie','ham',0.04000,1,2),
  ('femor_hills_carlin','valkyrie','battle_shield',0.01800,1,1),
  ('femor_hills_carlin','valkyrie','club_ring',0.01800,1,1),
  ('femor_hills_carlin','valkyrie','dark_helmet',0.01800,1,1),
  ('femor_hills_carlin','valkyrie','halberd',0.01800,1,1),
  ('femor_hills_carlin','valkyrie','plate_shield',0.01800,1,1),

  ('ancient_temple_thais','ghoul','brass_helmet',0.04000,1,1),
  ('ancient_temple_thais','ghoul','scale_armor',0.01500,1,1),
  ('ancient_temple_thais','ghoul','viking_helmet',0.01500,1,1),
  ('ancient_temple_thais','ghoul','life_ring',0.00300,1,1),
  ('ancient_temple_thais','rotworm','meat',0.08000,1,2),
  ('ancient_temple_thais','rotworm','copper_shield',0.01500,1,1),
  ('ancient_temple_thais','rotworm','ham',0.01500,1,3),
  ('ancient_temple_thais','rotworm','legion_helmet',0.01500,1,1),
  ('ancient_temple_thais','rotworm','mace',0.01500,1,1),
  ('ancient_temple_thais','rotworm','sword',0.01500,1,1),
  ('ancient_temple_thais','rotworm','katana',0.00300,1,1),
  ('ancient_temple_thais','troll','meat',0.07000,1,2),

  ('ancient_temple_thais_medium','cyclops','meat',0.10000,1,1),
  ('ancient_temple_thais_medium','cyclops','ham',0.04000,1,2),
  ('ancient_temple_thais_medium','cyclops','battle_shield',0.01500,1,1),
  ('ancient_temple_thais_medium','cyclops','club_ring',0.01500,1,1),
  ('ancient_temple_thais_medium','cyclops','dark_helmet',0.01500,1,1),
  ('ancient_temple_thais_medium','cyclops','halberd',0.01500,1,1),
  ('ancient_temple_thais_medium','cyclops','plate_shield',0.01500,1,1),
  ('ancient_temple_thais_medium','cyclops','longsword',0.04000,1,1),
  ('ancient_temple_thais_medium','cyclops','morning_star',0.04000,1,1),
  ('ancient_temple_thais_medium','cyclops','spellbook',0.01500,1,1),
  ('ancient_temple_thais_medium','cyclops','steel_shield',0.04000,1,1),
  ('ancient_temple_thais_medium','cyclops','two_handed_sword',0.01500,1,1),
  ('ancient_temple_thais_medium','cyclops','beholder_shield',0.01500,1,1),
  ('ancient_temple_thais_medium','cyclops','brass_armor',0.01500,1,1),
  ('ancient_temple_thais_medium','cyclops','broken_battle_axe',0.01500,1,1),
  ('ancient_temple_thais_medium','cyclops','chain_armor',0.01500,1,1),
  ('ancient_temple_thais_medium','cyclops','chain_legs',0.01500,1,1),
  ('ancient_temple_thais_medium','cyclops','double_axe',0.00300,1,1),
  ('ancient_temple_thais_medium','beholder','steel_shield',0.04500,1,1),
  ('ancient_temple_thais_medium','beholder','spellbook',0.01800,1,1),
  ('ancient_temple_thais_medium','beholder','beholder_shield',0.01800,1,1),
  ('ancient_temple_thais_medium','fire_devil','morning_star',0.03500,1,1),

  ('ancient_temple_thais_hard','dragon','dragon_ham',0.10000,1,3),
  ('ancient_temple_thais_hard','dragon','crossbow',0.04000,1,1),
  ('ancient_temple_thais_hard','dragon','longsword',0.04000,1,1),
  ('ancient_temple_thais_hard','dragon','mace',0.04000,1,1),
  ('ancient_temple_thais_hard','dragon','steel_shield',0.04000,1,1),
  ('ancient_temple_thais_hard','dragon','broadsword',0.01500,1,1),
  ('ancient_temple_thais_hard','dragon','double_axe',0.01500,1,1),
  ('ancient_temple_thais_hard','dragon','plate_legs',0.01500,1,1),
  ('ancient_temple_thais_hard','dragon','small_diamond',0.01500,1,3),
  ('ancient_temple_thais_hard','dragon','steel_helmet',0.01500,1,1),
  ('ancient_temple_thais_hard','dragon','dragon_hammer',0.00300,1,1),
  ('ancient_temple_thais_hard','dragon','dragon_shield',0.00300,1,1),
  ('ancient_temple_thais_hard','dragon','serpent_sword',0.00300,1,1),
  ('ancient_temple_thais_hard','dragon','strange_helmet',0.01500,1,1),
  ('ancient_temple_thais_hard','dragon','tower_shield',0.01500,1,1),
  ('ancient_temple_thais_hard','dragon','dragon_scale_mail',0.00300,1,1),
  ('ancient_temple_thais_hard','dragon','fire_sword',0.00300,1,1),
  ('ancient_temple_thais_hard','dragon','royal_helmet',0.00300,1,1),
  ('ancient_temple_thais_hard','dragon_lord','dragon_ham',0.12000,1,3),
  ('ancient_temple_thais_hard','dragon_lord','dragon_scale_mail',0.00800,1,1),
  ('ancient_temple_thais_hard','dragon_lord','dragon_shield',0.00800,1,1),
  ('ancient_temple_thais_hard','dragon_lord','dragon_hammer',0.00800,1,1),
  ('ancient_temple_thais_hard','dragon_lord','fire_sword',0.00800,1,1),
  ('ancient_temple_thais_hard','dragon_lord','royal_helmet',0.00800,1,1),
  ('ancient_temple_thais_hard','dragon_lord','tower_shield',0.01500,1,1),
  ('ancient_temple_thais_hard','dragon_lord','small_diamond',0.02500,1,3),

  ('cyclops_sternum_thais','cyclops','meat',0.10000,1,1),
  ('cyclops_sternum_thais','cyclops','ham',0.04000,1,2),
  ('cyclops_sternum_thais','cyclops','battle_shield',0.01500,1,1),
  ('cyclops_sternum_thais','cyclops','club_ring',0.01500,1,1),
  ('cyclops_sternum_thais','cyclops','dark_helmet',0.01500,1,1),
  ('cyclops_sternum_thais','cyclops','halberd',0.01500,1,1),
  ('cyclops_sternum_thais','cyclops','plate_shield',0.01500,1,1),
  ('cyclops_sternum_thais','cyclops_smith','meat',0.09000,1,1),
  ('cyclops_sternum_thais','cyclops_smith','ham',0.04000,1,2),
  ('cyclops_sternum_thais','cyclops_smith','battle_shield',0.01800,1,1),
  ('cyclops_sternum_thais','cyclops_smith','halberd',0.01800,1,1),

  ('orc_fortress','orc_warrior','battle_axe',0.04000,1,1),
  ('orc_fortress','orc_warrior','chain_armor',0.04000,1,1),
  ('orc_fortress','orc_warrior','chain_helmet',0.04000,1,1),
  ('orc_fortress','orc_warrior','halberd',0.04000,1,1),
  ('orc_fortress','orc_warrior','ham',0.04000,1,1),
  ('orc_fortress','orc_warrior','brass_legs',0.01500,1,1),
  ('orc_fortress','orc_warrior','broadsword',0.01500,1,1),
  ('orc_fortress','orc_warrior','plate_armor',0.01500,1,1),
  ('orc_fortress','orc_warrior','sword_ring',0.01500,1,1),
  ('orc_fortress','orc_warrior','plate_legs',0.00300,1,1),
  ('orc_fortress','orc_warrior','warrior_helmet',0.00300,1,1),
  ('orc_fortress','orc_berserker','battle_axe',0.04500,1,1),
  ('orc_fortress','orc_berserker','dark_helmet',0.01500,1,1),
  ('orc_fortress','orc_berserker','plate_legs',0.01500,1,1),
  ('orc_fortress','orc_berserker','protection_amulet',0.01500,1,1),
  ('orc_fortress','orc_berserker','two_handed_sword',0.01500,1,1),
  ('orc_fortress','orc_berserker','crusader_helmet',0.00300,1,1),
  ('orc_fortress','orc_berserker','dragon_hammer',0.00300,1,1),
  ('orc_fortress','orc_berserker','stealth_ring',0.00300,1,1),
  ('orc_fortress','orc_leader','plate_armor',0.02500,1,1),
  ('orc_fortress','orc_leader','warrior_helmet',0.01500,1,1),
  ('orc_fortress','orc_leader','crusader_helmet',0.00800,1,1),

  ('troll_caves_thais','troll','hand_axe',0.04000,1,1),
  ('troll_caves_thais','troll','leather_boots',0.04000,1,1),
  ('troll_caves_thais','troll','leather_helmet',0.04000,1,1),
  ('troll_caves_thais','troll','meat',0.04000,1,1),

  ('small_dragon_thais','dragon','dragon_ham',0.10000,1,3),
  ('small_dragon_thais','dragon','crossbow',0.04000,1,1),
  ('small_dragon_thais','dragon','longsword',0.04000,1,1),
  ('small_dragon_thais','dragon','mace',0.04000,1,1),
  ('small_dragon_thais','dragon','steel_shield',0.04000,1,1),
  ('small_dragon_thais','dragon','broadsword',0.01500,1,1),
  ('small_dragon_thais','dragon','double_axe',0.01500,1,1),
  ('small_dragon_thais','dragon','plate_legs',0.01500,1,1),
  ('small_dragon_thais','dragon','small_diamond',0.01500,1,3),
  ('small_dragon_thais','dragon','steel_helmet',0.01500,1,1),
  ('small_dragon_thais','dragon','dragon_hammer',0.00300,1,1),
  ('small_dragon_thais','dragon','dragon_shield',0.00300,1,1),
  ('small_dragon_thais','dragon','serpent_sword',0.00300,1,1),
  ('small_dragon_thais','dragon','strange_helmet',0.01500,1,1),
  ('small_dragon_thais','dragon','tower_shield',0.01500,1,1),
  ('small_dragon_thais','dragon','dragon_scale_mail',0.00300,1,1),
  ('small_dragon_thais','dragon','fire_sword',0.00300,1,1),
  ('small_dragon_thais','dragon','royal_helmet',0.00300,1,1),
  ('small_dragon_thais','dragon_lord','dragon_scale_mail',0.00800,1,1),
  ('small_dragon_thais','dragon_lord','dragon_shield',0.00800,1,1),
  ('small_dragon_thais','dragon_lord','fire_sword',0.00800,1,1),
  ('small_dragon_thais','dragon_lord','royal_helmet',0.00800,1,1),

  -- Orc Fortress (deep Venore variant): knight set pieces from stronger orcs.
  ('venore_orc_fortress_deep','orc_berserker', 'knight_armor', 0.00300, 1, 1),
  ('venore_orc_fortress_deep','orc_berserker', 'knight_legs',  0.00200, 1, 1),
  ('venore_orc_fortress_deep','orc_leader',    'knight_armor', 0.00800, 1, 1),
  ('venore_orc_fortress_deep','orc_leader',    'knight_legs',  0.00600, 1, 1),

  -- Shadowthorn Elves.
  ('venore_shadowthorn_elves', 'elf_scout',    'elvish_bow',      0.00400, 1, 1),
  ('venore_shadowthorn_elves', 'elf_scout',    'elven_amulet',    0.00200, 1, 1),
  ('venore_shadowthorn_elves', 'elf_scout',    'elvish_talisman', 0.00600, 1, 1),
  ('venore_shadowthorn_elves', 'elf_arcanist', 'elvish_bow',      0.00600, 1, 1),
  ('venore_shadowthorn_elves', 'elf_arcanist', 'elven_amulet',    0.00400, 1, 1),
  ('venore_shadowthorn_elves', 'elf_arcanist', 'elvish_talisman', 0.00800, 1, 1),

  -- Venore Dragon Lair (VDL).
  ('venore_dragon_lair_vdl', 'dragon',      'dragon_shield',     0.00400, 1, 1),
  ('venore_dragon_lair_vdl', 'dragon',      'dragon_hammer',     0.00300, 1, 1),
  ('venore_dragon_lair_vdl', 'dragon',      'royal_helmet',      0.00100, 1, 1),
  ('venore_dragon_lair_vdl', 'dragon',      'fire_sword',        0.00200, 1, 1),
  ('venore_dragon_lair_vdl', 'dragon',      'tower_shield',      0.00200, 1, 1),
  ('venore_dragon_lair_vdl', 'dragon',      'dragon_scale_mail', 0.00050, 1, 1),
  ('venore_dragon_lair_vdl', 'dragon_lord', 'dragon_shield',     0.00800, 1, 1),
  ('venore_dragon_lair_vdl', 'dragon_lord', 'dragon_hammer',     0.00600, 1, 1),
  ('venore_dragon_lair_vdl', 'dragon_lord', 'royal_helmet',      0.00400, 1, 1),
  ('venore_dragon_lair_vdl', 'dragon_lord', 'fire_sword',        0.00400, 1, 1),
  ('venore_dragon_lair_vdl', 'dragon_lord', 'tower_shield',      0.00300, 1, 1),
  ('venore_dragon_lair_vdl', 'dragon_lord', 'dragon_scale_mail', 0.00300, 1, 1),

  -- Carlin Amazon Camp.
  ('carlin_amazon_camp', 'amazon',   'amazon_shield', 0.00070, 1, 1),
  ('carlin_amazon_camp', 'amazon',   'amazon_armor',  0.00050, 1, 1),
  ('carlin_amazon_camp', 'valkyrie', 'amazon_shield', 0.00200, 1, 1),
  ('carlin_amazon_camp', 'valkyrie', 'amazon_armor',  0.00200, 1, 1),

  -- Carlin Dragon Lair.
  ('carlin_dragon_lair', 'dragon',      'dragon_shield', 0.00400, 1, 1),
  ('carlin_dragon_lair', 'dragon',      'dragon_hammer', 0.00300, 1, 1),
  ('carlin_dragon_lair', 'dragon',      'royal_helmet',  0.00100, 1, 1),
  ('carlin_dragon_lair', 'dragon_lord', 'dragon_shield', 0.00800, 1, 1),
  ('carlin_dragon_lair', 'dragon_lord', 'dragon_hammer', 0.00600, 1, 1),
  ('carlin_dragon_lair', 'dragon_lord', 'royal_helmet',  0.00400, 1, 1),

  -- Fibula Dragon Lair.
  ('fibula_dragon_lair', 'dragon',      'dragon_shield', 0.00400, 1, 1),
  ('fibula_dragon_lair', 'dragon',      'dragon_hammer', 0.00300, 1, 1),
  ('fibula_dragon_lair', 'dragon',      'royal_helmet',  0.00100, 1, 1),
  ('fibula_dragon_lair', 'dragon',      'fire_sword',    0.00200, 1, 1),
  ('fibula_dragon_lair', 'dragon_lord', 'dragon_shield', 0.00800, 1, 1),
  ('fibula_dragon_lair', 'dragon_lord', 'dragon_hammer', 0.00600, 1, 1),
  ('fibula_dragon_lair', 'dragon_lord', 'royal_helmet',  0.00400, 1, 1),
  ('fibula_dragon_lair', 'dragon_lord', 'fire_sword',    0.00400, 1, 1),

  -- Edron Rotworms / Cyclops.
  ('edron_rotworms_cyclops', 'cyclops',       'halberd',          0.00300, 1, 1),
  ('edron_rotworms_cyclops', 'cyclops',       'dark_helmet',      0.00200, 1, 1),
  ('edron_rotworms_cyclops', 'cyclops',       'wolf_tooth_chain', 0.00500, 1, 1),
  ('edron_rotworms_cyclops', 'cyclops_smith', 'halberd',          0.00600, 1, 1),
  ('edron_rotworms_cyclops', 'cyclops_smith', 'dark_helmet',      0.00400, 1, 1),
  ('edron_rotworms_cyclops', 'cyclops_smith', 'wolf_tooth_chain', 0.00500, 1, 1),

  -- Edron Dragon Lair (EDL).
  ('edron_dragon_lair_edl', 'dragon',      'dragon_shield', 0.00400, 1, 1),
  ('edron_dragon_lair_edl', 'dragon',      'dragon_hammer', 0.00300, 1, 1),
  ('edron_dragon_lair_edl', 'dragon',      'royal_helmet',  0.00100, 1, 1),
  ('edron_dragon_lair_edl', 'dragon',      'fire_sword',    0.00200, 1, 1),
  ('edron_dragon_lair_edl', 'dragon_lord', 'dragon_shield', 0.00800, 1, 1),
  ('edron_dragon_lair_edl', 'dragon_lord', 'dragon_hammer', 0.00600, 1, 1),
  ('edron_dragon_lair_edl', 'dragon_lord', 'royal_helmet',  0.00400, 1, 1),
  ('edron_dragon_lair_edl', 'dragon_lord', 'fire_sword',    0.00400, 1, 1),

  -- Hero Cave (Edron).
  ('edron_hero_cave_classic', 'hero', 'crown_armor',  0.00600, 1, 1),
  ('edron_hero_cave_classic', 'hero', 'crown_shield', 0.00500, 1, 1),
  ('edron_hero_cave_classic', 'hero', 'crown_helmet', 0.00400, 1, 1),
  ('edron_hero_cave_classic', 'hero', 'crown_legs',   0.00400, 1, 1),
  ('edron_hero_cave_classic', 'hero', 'fire_sword',   0.00300, 1, 1),
  ('edron_hero_cave_classic', 'hero', 'might_ring',   0.00600, 1, 1),
  ('hero_cave',               'hero', 'crown_armor',  0.00600, 1, 1),
  ('hero_cave',               'hero', 'crown_shield', 0.00500, 1, 1),
  ('hero_cave',               'hero', 'crown_helmet', 0.00400, 1, 1),
  ('hero_cave',               'hero', 'crown_legs',   0.00400, 1, 1),
  ('hero_cave',               'hero', 'fire_sword',   0.00300, 1, 1),
  ('hero_cave',               'hero', 'might_ring',   0.00600, 1, 1),

  -- Darashia Dragon Lair.
  ('darashia_dragon_lair', 'dragon',      'dragon_shield', 0.00400, 1, 1),
  ('darashia_dragon_lair', 'dragon',      'dragon_hammer', 0.00300, 1, 1),
  ('darashia_dragon_lair', 'dragon',      'royal_helmet',  0.00100, 1, 1),
  ('darashia_dragon_lair', 'dragon_lord', 'dragon_shield', 0.00800, 1, 1),
  ('darashia_dragon_lair', 'dragon_lord', 'dragon_hammer', 0.00600, 1, 1),
  ('darashia_dragon_lair', 'dragon_lord', 'royal_helmet',  0.00400, 1, 1)
on conflict (place_id, monster_id, item_id) do update set
  chance = excluded.chance,
  min_amount = excluded.min_amount,
  max_amount = excluded.max_amount;

------------------------------------------------------------
-- Training sessions (idle skill grind, vocation-specific).
------------------------------------------------------------
-- Each row is one resolved training session. We keep the resolved skill
-- delta + tries gained so the UI can show a history and so we can fold
-- tries into `characters.skill_tries` atomically.
create table if not exists public.training_sessions (
  id uuid primary key default gen_random_uuid(),
  character_id uuid not null references public.characters(id) on delete cascade,
  skill_type text not null,               -- 'sword' | 'axe' | 'club' | 'fist' | 'distance' | 'magic'
  duration_minutes int not null,
  tries_gained int not null default 0,
  start_skill int not null,
  end_skill int not null,
  created_at timestamptz not null default now()
);

create index if not exists training_sessions_character_idx
  on public.training_sessions (character_id, created_at desc);

alter table public.training_sessions enable row level security;
drop policy if exists "training_sessions owner read" on public.training_sessions;
create policy "training_sessions owner read" on public.training_sessions
  for select using (
    exists (
      select 1 from public.characters c
      where c.id = training_sessions.character_id and c.user_id = auth.uid()
    )
  );

------------------------------------------------------------
-- World bosses (server-wide raid events).
------------------------------------------------------------
-- Templates are the static catalogue: one row per iconic boss. Spawns are
-- created from templates on a biweekly schedule (Mon + Thu 20:00 UTC). Only
-- one boss is active at any given moment.
create table if not exists public.world_boss_templates (
  id text primary key,
  name text not null,
  description text,
  tier int not null,
  hp int not null,
  attack int not null,
  defense int not null,
  armor int not null default 10,
  element text not null default 'physical',
  min_level int not null default 1,
  sort_order int not null default 0
);

create table if not exists public.world_bosses (
  id uuid primary key default gen_random_uuid(),
  template_id text not null references public.world_boss_templates(id),
  name text not null,
  max_hp int not null,
  current_hp int not null,
  attack int not null,
  defense int not null,
  armor int not null,
  element text not null,
  min_level int not null,
  status text not null default 'active',   -- active | defeated | expired
  spawned_at timestamptz not null default now(),
  ends_at timestamptz not null,
  defeated_at timestamptz,
  total_participants int not null default 0,
  total_damage bigint not null default 0
);
create index if not exists world_bosses_status_idx
  on public.world_bosses (status, ends_at desc);

create table if not exists public.boss_attempts (
  id uuid primary key default gen_random_uuid(),
  boss_id uuid not null references public.world_bosses(id) on delete cascade,
  character_id uuid not null references public.characters(id) on delete cascade,
  damage_dealt int not null,
  rounds int not null,
  character_hp_after int not null,
  character_mp_after int not null,
  log jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists boss_attempts_boss_idx
  on public.boss_attempts (boss_id, created_at desc);
create index if not exists boss_attempts_character_idx
  on public.boss_attempts (character_id, created_at desc);

create table if not exists public.boss_rewards (
  id uuid primary key default gen_random_uuid(),
  boss_id uuid not null references public.world_bosses(id) on delete cascade,
  character_id uuid not null references public.characters(id) on delete cascade,
  rank int not null,                       -- 1..N (0 = consolation bucket)
  damage_share numeric(6,4) not null,      -- 0.0 - 1.0
  reward_xp int not null default 0,
  reward_gold int not null default 0,
  item_id text references public.items(id),
  item_quantity int not null default 1,
  claimed boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists boss_rewards_character_idx
  on public.boss_rewards (character_id, claimed, created_at desc);

-- RLS: all authed users can read bosses + attempts (leaderboard visible).
-- Writes are service-role only (handled in API routes).
alter table public.world_boss_templates enable row level security;
alter table public.world_bosses enable row level security;
alter table public.boss_attempts enable row level security;
alter table public.boss_rewards enable row level security;

drop policy if exists "boss_templates read" on public.world_boss_templates;
create policy "boss_templates read" on public.world_boss_templates
  for select using (auth.role() = 'authenticated');

drop policy if exists "bosses read" on public.world_bosses;
create policy "bosses read" on public.world_bosses
  for select using (auth.role() = 'authenticated');

drop policy if exists "boss_attempts read" on public.boss_attempts;
create policy "boss_attempts read" on public.boss_attempts
  for select using (auth.role() = 'authenticated');

drop policy if exists "boss_rewards owner read" on public.boss_rewards;
create policy "boss_rewards owner read" on public.boss_rewards
  for select using (
    exists (
      select 1 from public.characters c
      where c.id = boss_rewards.character_id and c.user_id = auth.uid()
    )
  );

-- Seed five iconic 7.4 bosses, ascending tier.
insert into public.world_boss_templates
  (id, name, description, tier, hp, attack, defense, armor, element, min_level, sort_order) values
  ('horned_fox', 'The Horned Fox',
   'A cunning lycanthrope, once the pride of Carlin\u2019s alchemists. A good first raid for brave adventurers.',
   1, 80000,  320, 40,  8, 'physical', 25, 1),
  ('orshabaal',  'Orshabaal',
   'A demon lord summoned into the material plane. His laughter echoes through the Plains of Havoc.',
   2, 200000, 450, 60, 12, 'fire',     40, 2),
  ('ferumbras',  'Ferumbras',
   'Eternal archmage of the Ferumbras'' Citadel. Bolts of raw magic crackle around him.',
   3, 400000, 600, 75, 15, 'energy',   60, 3),
  ('ghazbaran',  'Ghazbaran',
   'The Lord of Elements. Winters gather at his feet; his breath freezes the air.',
   4, 650000, 780, 90, 18, 'ice',      80, 4),
  ('morgaroth',  'Morgaroth',
   'The final triangle of Devildom. Only the mightiest heroes dare face him.',
   5, 1000000, 950, 105, 22, 'death', 100, 5)
on conflict (id) do update set
  name = excluded.name,
  description = excluded.description,
  tier = excluded.tier,
  hp = excluded.hp,
  attack = excluded.attack,
  defense = excluded.defense,
  armor = excluded.armor,
  element = excluded.element,
  min_level = excluded.min_level,
  sort_order = excluded.sort_order;

-- Trophy items awarded to top contributors. Flavour loot only (no stats).
insert into public.items (id, name, slot, type, atk, def, arm, range, level_req, vocation_req, price, description) values
  ('horned_fox_pelt',   'Horned Fox Pelt',   'none', 'trophy', 0, 0, 0, 0, 1, null,   500, 'Proof that you bested the Horned Fox.'),
  ('orshabaal_tooth',   'Orshabaal\u2019s Tooth', 'none', 'trophy', 0, 0, 0, 0, 1, null,  2000, 'A blackened fang still warm with brimstone.'),
  ('ferumbras_amulet',  'Ferumbras Amulet',  'none', 'trophy', 0, 0, 0, 0, 1, null,  5000, 'A crackling relic of the archmage.'),
  ('ghazbaran_shard',   'Ghazbaran Shard',   'none', 'trophy', 0, 0, 0, 0, 1, null, 10000, 'A sliver of eternal ice that never melts.'),
  ('morgaroth_horn',    'Morgaroth\u2019s Horn',  'none', 'trophy', 0, 0, 0, 0, 1, null, 25000, 'The ultimate prize of the Triangle.')
on conflict (id) do update set
  name = excluded.name,
  slot = excluded.slot,
  type = excluded.type,
  price = excluded.price,
  description = excluded.description;

-- Existing catalogue ids already match the sprite keys used by the UI.
update public.items
   set sprite_key = id
 where sprite_key is null;

------------------------------------------------------------
-- Daily-quest extension: add hunt-related quests.
------------------------------------------------------------
insert into public.daily_quests (id, name, description, target, reward_xp, reward_gold, metric, metric_value, vocation_filter) values
  ('hunt_kill_50',  'Cave Sweeper',    'Kill 50 monsters in hunting grounds.', 50,   600, 150, 'hunt_kills',  null, null),
  ('hunt_kill_150', 'Beast Slayer',    'Kill 150 monsters in hunting grounds.',150, 1500, 400, 'hunt_kills',  null, null),
  ('hunt_dmg_10k',  'Carve Through',   'Deal 10,000 damage in hunting grounds.',10000, 700, 200, 'hunt_damage', null, null),
  ('hunt_session_2','Two-Hour Veteran','Complete 2 hunting sessions today.',    2,    400, 100, 'hunt_sessions',null, null)
on conflict (id) do update set
  name = excluded.name,
  description = excluded.description,
  target = excluded.target,
  reward_xp = excluded.reward_xp,
  reward_gold = excluded.reward_gold,
  metric = excluded.metric,
  metric_value = excluded.metric_value,
  vocation_filter = excluded.vocation_filter;

------------------------------------------------------------
-- Premium Store: account entitlements (service-role writes only)
------------------------------------------------------------
create table if not exists public.premium_entitlements (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  premium_expires_at timestamptz null,
  stripe_customer_id text null,
  paypal_subscription_id text null,
  auto_loot_filter jsonb null,
  updated_at timestamptz not null default now()
);

create index if not exists premium_entitlements_expires_idx
  on public.premium_entitlements (premium_expires_at desc nulls last);

alter table public.premium_entitlements enable row level security;

drop policy if exists "premium_entitlements self read" on public.premium_entitlements;
create policy "premium_entitlements self read" on public.premium_entitlements
  for select using (auth.uid() = user_id);

insert into public.premium_entitlements (user_id)
  select id from public.profiles
  on conflict (user_id) do nothing;

------------------------------------------------------------
-- Premium Points (Stripe credits PP); in-game store spends PP
------------------------------------------------------------
create table if not exists public.stripe_pp_fulfillments (
  stripe_session_id text primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  points_credited int not null check (points_credited > 0),
  created_at timestamptz not null default now()
);

alter table public.stripe_pp_fulfillments enable row level security;

create index if not exists stripe_pp_fulfillments_user_idx on public.stripe_pp_fulfillments (user_id);

------------------------------------------------------------
-- Premium Points ledger (recent activity for in-game UI)
------------------------------------------------------------
create table if not exists public.premium_points_ledger (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  delta int not null,
  description text not null,
  kind text not null,
  created_at timestamptz not null default now()
);

create index if not exists premium_points_ledger_user_created_idx
  on public.premium_points_ledger (user_id, created_at desc);

alter table public.premium_points_ledger enable row level security;

drop policy if exists "premium_points_ledger self read" on public.premium_points_ledger;
create policy "premium_points_ledger self read" on public.premium_points_ledger
  for select using (auth.uid() = user_id);

------------------------------------------------------------
-- Cosmetics permanently unlocked via Premium Points (separate from Premium Account equip gate)
------------------------------------------------------------
create table if not exists public.premium_cosmetic_unlocks (
  user_id uuid not null references public.profiles(id) on delete cascade,
  cosmetic_id text not null,
  primary key (user_id, cosmetic_id)
);

alter table public.premium_cosmetic_unlocks enable row level security;

drop policy if exists "premium_cosmetic_unlocks self read" on public.premium_cosmetic_unlocks;
create policy "premium_cosmetic_unlocks self read" on public.premium_cosmetic_unlocks
  for select using (auth.uid() = user_id);

------------------------------------------------------------
-- Premium timed boosts (XP / loot); granted via PP store / legacy hooks
------------------------------------------------------------
create table if not exists public.premium_boost_timers (
  user_id uuid not null references public.profiles(id) on delete cascade,
  boost_sku text not null,
  expires_at timestamptz not null,
  primary key (user_id, boost_sku)
);

create index if not exists premium_boost_timers_expires_idx
  on public.premium_boost_timers (user_id, expires_at);

alter table public.premium_boost_timers enable row level security;

drop policy if exists "premium_boost_timers self read" on public.premium_boost_timers;
create policy "premium_boost_timers self read" on public.premium_boost_timers
  for select using (auth.uid() = user_id);

------------------------------------------------------------
-- One-time paid grants per character (level boost)
------------------------------------------------------------
create table if not exists public.character_entitlements (
  character_id uuid primary key references public.characters(id) on delete cascade,
  premium_level_boost_used_at timestamptz null
);

alter table public.character_entitlements enable row level security;

drop policy if exists "character_entitlements owner read" on public.character_entitlements;
create policy "character_entitlements owner read" on public.character_entitlements
  for select using (
    exists (
      select 1 from public.characters c
      where c.id = character_entitlements.character_id and c.user_id = auth.uid()
    )
  );

------------------------------------------------------------
-- Character cosmetics / titles (validated against premium catalog server-side)
------------------------------------------------------------
alter table public.characters add column if not exists premium_cosmetic_title text null;
alter table public.characters add column if not exists premium_name_glow text null;
alter table public.characters add column if not exists premium_outfit_id text null;
alter table public.characters add column if not exists premium_mount_id text null;

do $$ begin
  alter table public.characters add constraint premium_name_glow_check
    check (premium_name_glow is null or premium_name_glow in ('gold','purple'));
exception when duplicate_object then null;
end $$;

------------------------------------------------------------
-- Premium-only hunting hubs (Edron / Darashia clusters + classic Edron ids)
------------------------------------------------------------
alter table public.hunting_places add column if not exists requires_premium boolean not null default false;

update public.hunting_places set requires_premium = false where true;

update public.hunting_places set requires_premium = true
where id like 'edron%' or id like 'darashia%'
   or id in (
     'cyclops_camp',
     'hero_cave',
     'dragon_lair_edron',
     'goblin_cave_edron'
   );

------------------------------------------------------------
-- Premium uses expanded depot rows only (no separate stash table).
------------------------------------------------------------
drop table if exists public.character_stash;

------------------------------------------------------------
-- Premium Points: spend (authenticated) / credit (service role, Stripe webhook)
------------------------------------------------------------
create or replace function public.try_spend_premium_points(p_user_id uuid, p_cost int)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  nb int;
begin
  if auth.uid() is null or auth.uid() <> p_user_id then
    return json_build_object('ok', false, 'error', 'forbidden');
  end if;

  if p_cost <= 0 then
    return json_build_object('ok', false, 'error', 'invalid_cost');
  end if;

  update public.profiles
  set premium_points = premium_points - p_cost
  where id = p_user_id and premium_points >= p_cost
  returning premium_points into nb;

  if found then
    return json_build_object('ok', true, 'balance', nb);
  end if;

  select premium_points into nb from public.profiles where id = p_user_id;
  return json_build_object(
    'ok', false,
    'balance', coalesce(nb, 0),
    'error', 'insufficient'
  );
end;
$$;

revoke all on function public.try_spend_premium_points(uuid, int) from public;
grant execute on function public.try_spend_premium_points(uuid, int) to authenticated;

create or replace function public.credit_premium_points_service(p_user_id uuid, p_delta int)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  nb int;
begin
  if p_delta <= 0 then
    return json_build_object('ok', false, 'error', 'invalid_delta');
  end if;

  update public.profiles
  set premium_points = premium_points + p_delta
  where id = p_user_id
  returning premium_points into nb;

  if not found then
    return json_build_object('ok', false, 'error', 'user_not_found');
  end if;

  return json_build_object('ok', true, 'balance', nb);
end;
$$;

revoke all on function public.credit_premium_points_service(uuid, int) from public;
grant execute on function public.credit_premium_points_service(uuid, int) to service_role;

create or replace function public.fulfill_stripe_pp_session(p_session_id text, p_user_id uuid, p_points int)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  ins_id text;
  nb int;
begin
  if p_points <= 0 then
    return json_build_object('ok', false, 'error', 'invalid_points');
  end if;

  insert into public.stripe_pp_fulfillments (stripe_session_id, user_id, points_credited)
  values (p_session_id, p_user_id, p_points)
  on conflict (stripe_session_id) do nothing
  returning stripe_session_id into ins_id;

  if ins_id is null then
    return json_build_object('ok', true, 'duplicate', true);
  end if;

  update public.profiles
  set premium_points = premium_points + p_points
  where id = p_user_id
  returning premium_points into nb;

  if not found then
    delete from public.stripe_pp_fulfillments where stripe_session_id = p_session_id;
    return json_build_object('ok', false, 'error', 'user_not_found');
  end if;

  return json_build_object('ok', true, 'balance', nb);
end;
$$;

revoke all on function public.fulfill_stripe_pp_session(text, uuid, int) from public;
grant execute on function public.fulfill_stripe_pp_session(text, uuid, int) to service_role;

