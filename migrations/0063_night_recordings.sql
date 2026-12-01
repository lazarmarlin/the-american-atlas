-- Night recordings (a parabolic mic): what was heard at a hunt spot after dark, and the sale.
create table if not exists hunt_recordings (
  id text primary key,
  user_id text not null,
  kind text,
  quality integer not null,
  spot_id text not null,
  spot_name text not null default '',
  win integer not null,
  at timestamptz not null default now(),
  sold_at timestamptz,
  sold_to text,
  sold_for integer,
  unique (user_id, spot_id, win)
);
create index if not exists hunt_recordings_user on hunt_recordings (user_id, at desc);
