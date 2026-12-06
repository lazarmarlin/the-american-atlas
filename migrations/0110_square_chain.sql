-- City squares, Chain race: chains from a start edge to a goal square, and squares that change hands.
alter table square_games add column if not exists layout text;
alter table square_games add column if not exists winner text;
alter table square_games add column if not exists won_at timestamptz;
-- Who holds each square now (a capture moves it). lost_by: who had it before (taking it back is quicker).
create table if not exists square_owners (
  board_id text not null,
  square integer not null,
  user_id text not null,
  since timestamptz not null default now(),
  safe_until timestamptz,
  lost_by text,
  primary key (board_id, square)
);
-- The edge each player starts from (given out in turn as they first play).
create table if not exists square_sides (
  board_id text not null,
  user_id text not null,
  side text not null,
  turn integer not null,
  primary key (board_id, user_id)
);
-- A capture under way: parked in someone's square since started_at.
create table if not exists square_captures (
  board_id text not null,
  user_id text not null,
  square integer not null,
  started_at timestamptz not null default now(),
  primary key (board_id, user_id)
);
-- The mode list takes "chain" too.
alter table square_games drop constraint if exists square_games_mode_check;
alter table square_games add constraint square_games_mode_check check (mode in ('together', 'race', 'chain'));
