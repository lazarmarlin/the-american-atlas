-- City squares, Legs: always an X to head for (square-legs.ts).
alter table square_games add column if not exists legs boolean not null default false;
create table if not exists square_legs (
  board_id text not null,
  user_id text not null,
  n integer not null,
  target integer not null,
  dealt_at timestamptz not null default now(),
  done_at timestamptz,
  -- Someone else got to the X first (Together): no reward, just the next leg.
  gone boolean not null default false,
  primary key (board_id, user_id, n)
);
