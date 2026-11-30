-- Group hunts: friends gathering at the same hunt spot. With two of you there (three for the
-- rarest) inside 20 minutes, a legendary turns up for the group.
create table if not exists hunt_gatherings (
  user_id text not null,
  spot_id text not null,
  win integer not null,
  at timestamptz not null default now(),
  primary key (user_id, spot_id, win)
);
create index if not exists hunt_gatherings_spot on hunt_gatherings (spot_id, at desc);
-- Who was there for a group catch.
create table if not exists group_catches (
  specimen_id text primary key,
  spot_id text not null,
  win integer not null,
  members text not null
);
