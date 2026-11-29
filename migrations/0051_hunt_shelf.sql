-- Cryptid Hunt's Shelf: specimens in jars (a hair tuft, a feather…), how many you have of each
-- and how many you've ever found; charms made from them (worn for XP and powers); and the spots
-- you've searched for traces (once a spot a window).
create table if not exists cryptid_relics (
  user_id text not null,
  kind text not null,
  n integer not null default 0,
  found integer not null default 0,
  primary key (user_id, kind)
);
create table if not exists cryptid_charms (
  id text primary key,
  user_id text not null,
  kind text not null,
  made_at timestamptz not null default now(),
  ready_at timestamptz not null,
  worn boolean not null default false
);
create index if not exists cryptid_charms_user on cryptid_charms (user_id);
create table if not exists cryptid_searches (
  user_id text not null,
  spot_id text not null,
  win bigint not null,
  reason text not null,
  at timestamptz not null default now(),
  primary key (user_id, spot_id, win, reason)
);
