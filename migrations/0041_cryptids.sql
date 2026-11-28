-- Cryptid Hunt: hunt spots kept a map tile at a time (for everyone), and catches.
create table if not exists cryptid_spots (
  tile text primary key,
  spots jsonb,
  looked_at timestamptz,
  tried_at timestamptz
);

create table if not exists cryptid_specimens (
  id text primary key,
  user_id text not null,
  kind text not null,
  form text not null default 'normal',
  spot_id text not null,
  spot_name text not null default '',
  spot_kind text not null default '',
  state text not null default '',
  county text not null default '',
  lat double precision not null,
  lon double precision not null,
  win integer not null,
  traits jsonb not null,
  notable jsonb,
  grade text,
  photo text,
  gifted_from text,
  caught_at timestamptz not null default now(),
  unique (user_id, spot_id, win)
);
create index if not exists cryptid_specimens_user on cryptid_specimens (user_id, caught_at desc);
