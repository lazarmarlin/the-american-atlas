-- Sightings Gold Casts: 25 numbered copies of each Ultra Rare, Legendary or Sacred card, across all
-- players. A row per serial pulled (who pulled it, and when); the card itself lives in
-- sightings_cards as "<card>~gold~<serial>".
create table if not exists sightings_gold (
  card_id text not null,
  serial integer not null,
  user_id text not null,
  pulled_at timestamptz not null default now(),
  primary key (card_id, serial)
);
create index if not exists sightings_gold_pulled on sightings_gold (pulled_at desc);
