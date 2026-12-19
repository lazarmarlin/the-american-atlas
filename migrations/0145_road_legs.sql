-- Friends on the same Long Road leg (lib/long-road/shared.ts): the leg's stops, a code to join it, and
-- one tank of gas for everyone on it.
create table if not exists road_legs (
  id text primary key,
  owner text not null,
  code text not null unique,
  mode text not null,
  stops jsonb not null,
  gas integer not null default 0,
  members text[] not null default '{}',
  created_at timestamptz not null default now()
);
