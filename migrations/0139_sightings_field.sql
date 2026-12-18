-- SIGHTINGS field swaps (src/lib/sightings/field-swap.ts): people standing in the same place, each
-- offering one card to the other. When both have offered, the cards change hands.
create table if not exists sightings_field (
  user_id text primary key,
  lat double precision not null,
  lon double precision not null,
  seen_at timestamptz not null default now(),
  offer_to text,
  offer_card text,
  -- The last swap made (shown once, to the one who offered first).
  last_gave text,
  last_got text
);
create index if not exists sightings_field_seen on sightings_field (seen_at);
