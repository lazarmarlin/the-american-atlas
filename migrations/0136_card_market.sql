-- SIGHTINGS card market (src/lib/sightings/market.ts) and packs earned by playing.
-- Rewards: one row per thing earned or used up, so each can only happen once (a first win against a
-- computer opponent, a win against a friend, a pack or a card bought at the counter on a given day).
create table if not exists sightings_rewards (
  user_id text not null,
  ref text not null,
  kind text not null,
  created_at timestamptz not null default now(),
  primary key (user_id, ref)
);
create index if not exists sightings_rewards_kind on sightings_rewards (user_id, kind);

-- Cards players put up for sale. The card leaves the seller's collection while it's listed.
create table if not exists sightings_listings (
  id text primary key,
  seller_id text not null,
  card_id text not null,
  price integer not null,
  created_at timestamptz not null default now(),
  sold_at timestamptz,
  buyer_id text,
  buyer_npc text,
  closed_at timestamptz
);
create index if not exists sightings_listings_open on sightings_listings (created_at desc) where sold_at is null and closed_at is null;
create index if not exists sightings_listings_seller on sightings_listings (seller_id, created_at desc);
