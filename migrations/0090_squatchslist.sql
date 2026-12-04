-- Squatchslist (squatch.ts, squatch-desk.ts): local listings.
create table if not exists sq_posts (
  id text primary key,
  user_id text,
  who text,
  section text not null,
  title text not null,
  body text not null default '',
  item text,
  qty integer not null default 1,
  price_cents integer not null default 0,
  status text not null default 'open',
  reports integer not null default 0,
  day integer,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '7 days',
  buyer_id text,
  done_at timestamptz
);
create index if not exists sq_posts_open on sq_posts (status, section, created_at desc);
create index if not exists sq_posts_user on sq_posts (user_id, created_at desc);
create unique index if not exists sq_posts_npc_day on sq_posts (day, who, title) where user_id is null;
-- Townsfolk "wanted" posts can be filled once by each player.
create table if not exists sq_fills (
  post_id text not null,
  user_id text not null,
  at timestamptz not null default now(),
  primary key (post_id, user_id)
);
create table if not exists sq_reports (
  post_id text not null,
  user_id text not null,
  at timestamptz not null default now(),
  primary key (post_id, user_id)
);
-- What you've got coming: pick it up at a post office place near you, or it's mailed after a day.
create table if not exists sq_pickups (
  id text primary key,
  user_id text not null,
  item text not null,
  qty integer not null,
  what text not null,
  created_at timestamptz not null default now(),
  picked_at timestamptz
);
create index if not exists sq_pickups_user on sq_pickups (user_id, picked_at);
-- One batch of townsfolk posts a day.
create table if not exists sq_days (
  day integer primary key,
  state text not null default 'making',
  at timestamptz not null default now()
);
