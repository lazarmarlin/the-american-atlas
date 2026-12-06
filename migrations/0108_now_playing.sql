-- What someone's listening to, if they share it (Settings › Share what I'm listening to): posted
-- by their phone when the song changes; cleared when it stops or they stop sharing.
create table if not exists now_playing (
  user_id text primary key,
  title text not null,
  artist text not null default '',
  app text not null default '',
  updated_at timestamptz not null default now()
);
