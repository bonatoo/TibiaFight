---
name: Rewrite market_buy SQL
overview: Replace the current `market_buy` implementation in [supabase/schema.sql](c:\Users\feste\Documents\TibiaFight\supabase\schema.sql) with plain `SELECT`/`UPDATE`/`INSERT`/`DELETE` (no `EXECUTE`/`format`), simple names, and a block label where names could shadow columns. Optionally simplify the equipment depot path with `generate_series`; keep a short `WHILE` only for stackable merging (same behavior as today’s logic and [src/lib/game/depot-service.ts](c:\Users\feste\Documents\TibiaFight\src\lib\game\depot-service.ts)).
todos:
  - id: replace-market-buy
    content: In supabase/schema.sql, replace market_buy with static-SQL version; update section comment; keep grants/signature/json errors.
    status: completed
  - id: verify-shadowing
    content: Double-check mb.* qualification and FOUND/NOT FOUND branches after SELECT INTO for listing, buyer, and depot pick.
    status: completed
isProject: false
---

# Rewrite `market_buy` with static SQL

## Table name note

The schema defines **`public.depot`** (singular), not `depots`. The plan below uses that table.

## Current definitions (from schema)

**[`market_listings`](c:\Users\feste\Documents\TibiaFight\supabase\schema.sql)** — P2P offers with escrow semantics:

```221:230:c:\Users\feste\Documents\TibiaFight\supabase\schema.sql
create table if not exists public.market_listings (
  id uuid primary key default gen_random_uuid(),
  seller_id uuid not null references public.characters(id) on delete cascade,
  item_id text not null references public.items(id) on delete cascade,
  quantity int not null check (quantity > 0 and quantity <= 100),
  price_gold int not null check (price_gold > 0),
  -- Escrow offers: only `active` rows exist (buy/cancel delete the row; `sold`/`cancelled` reserved for future soft-delete).
  status text not null default 'active' check (status in ('active', 'sold', 'cancelled')),
  created_at timestamptz not null default now()
);
```

**[`depot`](c:\Users\feste\Documents\TibiaFight\supabase\schema.sql)** — per-character storage rows (`quantity` capped 1–100):

```191:197:c:\Users\feste\Documents\TibiaFight\supabase\schema.sql
create table if not exists public.depot (
  id uuid primary key default gen_random_uuid(),
  character_id uuid not null references public.characters(id) on delete cascade,
  item_id text not null references public.items(id) on delete cascade,
  quantity int not null check (quantity > 0 and quantity <= 100),
  acquired_at timestamptz not null default now()
);
```

## What will change

- Edit **only** [`supabase/schema.sql`](c:\Users\feste\Documents\TibiaFight\supabase\schema.sql): replace the body of `public.market_buy(p_listing_id uuid, p_buyer_id uuid)` (lines ~247–378 today) and refresh the header comment (remove the `format()`/`EXECUTE` guidance; state that the function uses static SQL).
- Keep the existing signature, `returns jsonb`, `security definer`, `set search_path = public`, `grant execute ... to service_role`, and the same JSON error codes (`listing_not_found`, `cannot_buy_own_listing`, `buyer_not_found`, `not_enough_gold`, `server_error`) so callers (e.g. [src/lib/game/market-service.ts](c:\Users\feste\Documents\TibiaFight\src\lib\game\market-service.ts)) stay compatible.

## Static SQL flow (same business rules as today)

```mermaid
flowchart TD
  lockListing[Lock listing FOR UPDATE]
  checkFound{Found?}
  selfBuy{Seller equals buyer?}
  lockBuyer[Lock buyer gold FOR UPDATE]
  goldOk{Gold >= price?}
  lockSeller[Lock seller row FOR UPDATE]
  pay[Subtract buyer gold, add seller gold]
  del[Delete listing]
  slot{items.slot = none?}
  stackLoop[Fill partial stacks then insert chunks]
  equipInsert[Insert one row per unit]
  ok[Return ok true]

  lockListing --> checkFound
  checkFound -->|no| err1[listing_not_found]
  checkFound -->|yes| selfBuy
  selfBuy -->|yes| err2[cannot_buy_own_listing]
  selfBuy -->|no| lockBuyer
  lockBuyer -->|no row| err3[buyer_not_found]
  lockBuyer --> goldOk
  goldOk -->|no| err4[not_enough_gold]
  goldOk -->|yes| lockSeller
  lockSeller --> pay
  pay --> del
  del --> slot
  slot -->|yes| stackLoop
  slot -->|no| equipInsert
  stackLoop --> ok
  equipInsert --> ok
```

## Implementation details

1. **Listing read** — Static `SELECT ml.seller_id, ml.item_id, ml.quantity, ml.price_gold INTO ... FROM public.market_listings ml WHERE ml.id = p_listing_id FOR UPDATE`. Use `IF NOT FOUND THEN ...` for `listing_not_found` (clearer than `item_id IS NULL` after `INTO`).
2. **Self-purchase** — `IF seller_id = p_buyer_id THEN ...` (unchanged intent).
3. **Buyer gold** — `SELECT c.gold INTO ... FROM public.characters c WHERE c.id = p_buyer_id FOR UPDATE`; `IF NOT FOUND` → `buyer_not_found`; compare to `price_gold`.
4. **Seller lock** — `PERFORM 1 FROM public.characters c WHERE c.id = seller_id FOR UPDATE` so gold transfers are ordered with listing lock (seller should exist by FK).
5. **Gold updates** — Two plain `UPDATE public.characters SET gold = gold ± price_gold WHERE id = ...`.
6. **Listing removal** — `DELETE FROM public.market_listings WHERE id = p_listing_id`.
7. **Depot** — `SELECT i.slot INTO ... FROM public.items i WHERE i.id = ...`; if missing slot → `server_error`.
8. **Variable / column shadowing** — Declare names `seller_id`, `item_id`, `quantity`, `price_gold`, `buyer_gold`, `slot`, `rem`, `room`, `depot_id` (or similar). Add a block label (e.g. `<<mb>>`) and qualify PL/pgSQL variables in SQL predicates where a bare name could match a column (e.g. `d.item_id = mb.item_id`, `i.id = mb.item_id`, `generate_series(1, mb.quantity)`).
9. **Stackable (`slot = 'none'`)** — Keep the same small `WHILE rem > 0` as today, but with **only** static `SELECT`/`UPDATE`/`INSERT` and PL variables (no `EXECUTE`). This preserves merge behavior aligned with `addToDepot`.
10. **Non-stackable** — Replace the per-unit `WHILE` with one static statement: `INSERT INTO public.depot (character_id, item_id, quantity) SELECT p_buyer_id, mb.item_id, 1 FROM generate_series(1, mb.quantity);` (listing `quantity` is already capped at 100, so row count is bounded).
11. **Exception handler** — Keep the broad `WHEN OTHERS` → `server_error` unless you explicitly want stricter errors later.

## Deliverable for you (full replacement function — not applied until you approve)

Use this as the target shape when editing the file (comments can be shortened to one line):

```sql
create or replace function public.market_buy(p_listing_id uuid, p_buyer_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
<<mb>>
declare
  seller_id uuid;
  item_id text;
  quantity int;
  price_gold int;
  buyer_gold int;
  slot text;
  rem int;
  room int;
  depot_id uuid;
begin
  select ml.seller_id, ml.item_id, ml.quantity, ml.price_gold
    into seller_id, item_id, quantity, price_gold
    from public.market_listings ml
   where ml.id = p_listing_id
   for update;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'listing_not_found');
  end if;

  if seller_id = p_buyer_id then
    return jsonb_build_object('ok', false, 'error', 'cannot_buy_own_listing');
  end if;

  select c.gold into buyer_gold
    from public.characters c
   where c.id = p_buyer_id
   for update;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'buyer_not_found');
  end if;

  if buyer_gold < price_gold then
    return jsonb_build_object('ok', false, 'error', 'not_enough_gold');
  end if;

  perform 1 from public.characters c where c.id = seller_id for update;

  update public.characters set gold = gold - price_gold where id = p_buyer_id;
  update public.characters set gold = gold + price_gold where id = seller_id;

  delete from public.market_listings where id = p_listing_id;

  select i.slot into slot from public.items i where i.id = mb.item_id;

  if slot is null then
    return jsonb_build_object('ok', false, 'error', 'server_error');
  end if;

  rem := quantity;

  if slot = 'none' then
    while rem > 0 loop
      select d.id, 100 - d.quantity
        into depot_id, room
        from public.depot d
       where d.character_id = p_buyer_id
         and d.item_id = mb.item_id
         and d.quantity < 100
       order by d.quantity desc
       limit 1
       for update;

      if found and coalesce(room, 0) > 0 then
        update public.depot d
           set quantity = d.quantity + least(rem, room)
         where d.id = depot_id;
        rem := rem - least(rem, room);
      else
        insert into public.depot (character_id, item_id, quantity)
        values (p_buyer_id, mb.item_id, least(rem, 100));
        rem := rem - least(rem, 100);
      end if;
    end loop;
  else
    insert into public.depot (character_id, item_id, quantity)
    select p_buyer_id, mb.item_id, 1
      from generate_series(1, mb.quantity);
  end if;

  return jsonb_build_object('ok', true);
exception
  when others then
    return jsonb_build_object('ok', false, 'error', 'server_error');
end;
$$;
```

**Sanity check on `IF found`:** After `SELECT ... INTO` in PL/pgSQL, `FOUND` reflects whether the `SELECT` returned a row — use that instead of `depot_id is not null` so the first iteration does not reuse a stale `depot_id`.

## Ultra-minimal depot variant (optional)

If you prefer **zero** `WHILE` for stackables: a single `INSERT INTO depot ... VALUES (p_buyer_id, mb.item_id, mb.quantity)` is valid (listing `quantity` ≤ 100), but it **will not** merge into existing partial stacks; only choose this if you explicitly accept that UX change.
