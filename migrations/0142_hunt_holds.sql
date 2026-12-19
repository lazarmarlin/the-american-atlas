-- Holds (lib/hunt.ts holdCryptid): a cryptid kept at its spot for you past its two-hour window,
-- so a planned trip doesn't end at an empty spot. One at a time, three a day.
create table if not exists hunt_holds (
  id text primary key,
  user_id text not null,
  tile text not null,
  spot_id text not null,
  creature text not null,
  win integer not null,
  created_at timestamptz not null default now(),
  held_until timestamptz not null
);
create index if not exists hunt_holds_user on hunt_holds (user_id, held_until);
