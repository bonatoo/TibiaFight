/**
 * Smoke-test public.market_buy against an in-memory Postgres (PGLite).
 * Run: node scripts/test-market-buy.mjs
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';

const __dirname = dirname(fileURLToPath(import.meta.url));
const schemaPath = join(__dirname, '..', 'supabase', 'schema.sql');
const full = readFileSync(schemaPath, 'utf8');
const fnMatch = full.match(
  /create or replace function public\.market_buy\([\s\S]*?\n\$\$;/i,
);
if (!fnMatch) {
  console.error('Could not extract market_buy from schema.sql');
  process.exit(1);
}
const marketBuySql = fnMatch[0];

const pg = new PGlite();

await pg.exec(`
  create table public.characters (
    id uuid primary key,
    gold int not null default 0
  );

  create table public.items (
    id text primary key,
    slot text not null
  );

  create table public.market_listings (
    id uuid primary key,
    seller_id uuid not null references public.characters(id),
    item_id text not null references public.items(id),
    quantity int not null check (quantity > 0 and quantity <= 100),
    price_gold int not null check (price_gold > 0),
    status text not null default 'active' check (status in ('active', 'sold', 'cancelled'))
  );

  create table public.depot (
    id uuid primary key default gen_random_uuid(),
    character_id uuid not null references public.characters(id) on delete cascade,
    item_id text not null references public.items(id) on delete cascade,
    quantity int not null check (quantity > 0 and quantity <= 100),
    acquired_at timestamptz not null default now()
  );
`);

await pg.exec(marketBuySql);
await pg.exec(`grant execute on function public.market_buy(uuid, uuid) to public;`);

const seller = '00000000-0000-0000-0000-000000000001';
const buyer = '00000000-0000-0000-0000-000000000002';
const listing = '11111111-1111-1111-1111-111111111111';

await pg.exec(`
  insert into public.characters (id, gold) values
    ('${seller}'::uuid, 100),
    ('${buyer}'::uuid, 500);
  insert into public.items (id, slot) values ('test_sword', 'none');
  insert into public.market_listings (id, seller_id, item_id, quantity, price_gold) values
    ('${listing}'::uuid, '${seller}'::uuid, 'test_sword', 5, 100);
`);

const res = await pg.query(`select public.market_buy($1::uuid, $2::uuid) as r`, [listing, buyer]);
const row = res.rows[0];
const ok = row?.r?.ok === true;
if (!ok) {
  console.error('market_buy returned:', row?.r);
  process.exit(1);
}

const check = await pg.query(
  `
  select
    (select gold from public.characters where id = $1::uuid) as buyer_gold,
    (select gold from public.characters where id = $2::uuid) as seller_gold,
    (select coalesce(sum(quantity), 0) from public.depot where character_id = $1::uuid and item_id = 'test_sword') as buyer_depot_qty
`,
  [buyer, seller],
);
const { buyer_gold, seller_gold, buyer_depot_qty } = check.rows[0];
if (buyer_gold !== 400 || seller_gold !== 200 || Number(buyer_depot_qty) !== 5) {
  console.error('Unexpected state:', check.rows[0]);
  process.exit(1);
}

console.log('OK: market_buy smoke test passed (gold transfer + depot delivery).');
process.exit(0);
