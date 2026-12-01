-- Life in your room (room-life.ts): gifts your pets leave overnight, and what you've photographed at the window.
create table if not exists hunt_pet_gifts (
  user_id text not null,
  pet_id text not null,
  day integer not null,
  gift jsonb not null,
  taken_at timestamptz,
  primary key (user_id, pet_id, day)
);
create table if not exists hunt_peeks (
  user_id text not null,
  slot integer not null,
  kind text not null,
  at timestamptz not null default now(),
  primary key (user_id, slot)
);
