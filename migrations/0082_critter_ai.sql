-- Critter, written by an AI (critter-ai.ts): each day's fresh posts (the same for everyone), your
-- private threads (your comments and the accounts' replies), and how many replies you've had today.
create table if not exists critter_ai_days (
  day integer primary key,
  state text not null default 'making',
  at timestamptz not null default now()
);
create table if not exists critter_ai_posts (
  id text primary key,
  day integer not null,
  at timestamptz not null,
  handle text not null,
  text text not null
);
create index if not exists critter_ai_posts_day on critter_ai_posts (day);
create table if not exists critter_comments (
  id text primary key,
  user_id text not null,
  post_id text not null,
  parent_id text,
  who text not null,
  text text not null,
  at timestamptz not null default now()
);
create index if not exists critter_comments_thread on critter_comments (user_id, post_id, at);
create table if not exists critter_ai_usage (
  user_id text not null,
  day integer not null,
  n integer not null default 0,
  primary key (user_id, day)
);
