-- A group legendary is a team photo: the first shot starts a minute, everyone gathered then has
-- to shoot inside it, and the best shot counts for all of them.
create table if not exists group_rounds (
  spot_id text not null,
  win integer not null,
  started_at timestamptz not null default now(),
  -- Who has to shoot (everyone gathered when the first shot was taken; anyone who shoots joins).
  members text[] not null,
  primary key (spot_id, win)
);
create table if not exists group_shots (
  spot_id text not null,
  win integer not null,
  user_id text not null,
  at timestamptz not null default now(),
  clear boolean not null,
  -- Higher is better: clear first, then how sharp and well framed (bounty.ts ShotFacts).
  score double precision not null,
  shot jsonb not null,
  odds integer not null default 1,
  -- The picture (a JPEG data URL): only the best one so far is kept, for everyone to have.
  photo text,
  primary key (spot_id, win, user_id)
);
