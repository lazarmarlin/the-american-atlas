-- Sightings settings kept on the account (the other player's game checks them too).
-- sacred: play with the sacred figures' cards (on unless turned off).
create table if not exists sightings_prefs (
  user_id text primary key,
  sacred boolean not null default true,
  updated_at timestamptz not null default now()
);
