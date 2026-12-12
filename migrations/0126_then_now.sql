-- Then and now (explorer): old photos of a place from the Library of Congress and Wikimedia Commons,
-- looked up once and kept a while.
create table if not exists explorer_old_photos (
  place_id text primary key,
  photos jsonb not null default '[]'::jsonb,
  fetched_at timestamptz not null default now()
);
