-- Chat games: a notification for whoever's up next (board-play.ts › playGame), picked up by the
-- phone's background check (/api/notify), shown once each.
create table if not exists game_nudges (
  id text primary key,
  user_id text not null,
  board_id text not null,
  thread text not null,
  title text not null,
  body text not null,
  created_at timestamptz not null default now()
);
create index if not exists game_nudges_user on game_nudges (user_id, created_at desc);

