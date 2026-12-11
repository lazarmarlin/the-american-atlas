-- Boards you've put away (src/lib/boards.ts setBoardArchived): just for you, your own boards or ones
-- shared with you. Nothing changes for anyone else on the board.
create table if not exists board_archive (
  user_id text not null,
  board_id text not null,
  archived_at timestamptz not null default now(),
  primary key (user_id, board_id)
);
