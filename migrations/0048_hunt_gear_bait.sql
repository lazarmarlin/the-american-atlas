-- Cryptid Hunt: gear and bait.
-- What you carry: 'gear:<kind>', 'ing:<ingredient>', 'spec:<local specialty>' or 'bait:<food>', and how many.
create table if not exists cryptid_bag (
  user_id text not null,
  item text not null,
  n integer not null default 0 check (n >= 0),
  primary key (user_id, item)
);

-- Pickups: each place hands you something once a day. Started when you get there; done 20 seconds later.
create table if not exists cryptid_pickups (
  user_id text not null,
  supply_id text not null,
  day integer not null,
  started_at timestamptz not null default now(),
  done_at timestamptz,
  item text,
  primary key (user_id, supply_id, day)
);

-- Bait set out at a hunt spot, and the creature it's calling (picked when it's set; a surprise until it arrives).
create table if not exists cryptid_baits (
  id text primary key,
  user_id text not null,
  food text not null,
  kind text not null,
  spot_id text not null,
  tile text not null,
  spot_name text not null default '',
  spot_kind text not null default '',
  lat double precision not null,
  lon double precision not null,
  set_at timestamptz not null default now(),
  caught_at timestamptz
);
create index if not exists cryptid_baits_user on cryptid_baits (user_id, set_at desc);

-- Bait on the stove: 20 minutes, then it goes into the bag (collected the next time the bag is read).
create table if not exists cryptid_cooking (
  id text primary key,
  user_id text not null,
  food text not null,
  started_at timestamptz not null default now(),
  collected_at timestamptz
);
create index if not exists cryptid_cooking_user on cryptid_cooking (user_id, started_at desc);
