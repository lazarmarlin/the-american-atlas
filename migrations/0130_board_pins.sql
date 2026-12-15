-- Boards you've pinned to the top of your list (src/lib/boards.ts setBoardPinned): just for you.
create table if not exists board_pins (
  user_id text not null,
  board_id text not null,
  pinned_at timestamptz not null default now(),
  primary key (user_id, board_id)
);
