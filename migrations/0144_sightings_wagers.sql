-- Wagers at Luann's card table (lib/sightings/wagers.ts): a game of Sightings for Bounty Bucks against
-- a regular. The server keeps the dealt table and the regular's seed, and replays the game to settle.
create table if not exists sightings_wagers (
  id text primary key,
  user_id text not null,
  regular text not null,
  stake integer not null,
  payout integer not null,
  level text not null,
  seed bigint not null,
  start jsonb not null,
  my_deck text not null default '',
  ai_deck text not null default '',
  created_at timestamptz not null default now(),
  settled_at timestamptz,
  result text
);
create index if not exists sightings_wagers_user on sightings_wagers (user_id, created_at);
-- Against a friend in a chat game: each player's stake held here, paid out when the game ends.
alter table sightings_wagers add column if not exists kind text not null default 'regular';
alter table sightings_wagers add column if not exists board_id text;
alter table sightings_wagers add column if not exists opponent text;
create index if not exists sightings_wagers_board on sightings_wagers (board_id) where board_id is not null;
