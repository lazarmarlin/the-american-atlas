-- Chat games (tic-tac-toe, four in a row, cryptid duel, hot or cold, twenty questions, would you
-- rather): a board's game as it stands (board-play.ts). Kept apart from boards.doc because the
-- server checks every move and keeps secrets (a hidden pin, the answer) out of what others see.
create table if not exists board_play (
  board_id text primary key,
  state jsonb not null,
  version integer not null default 0,
  updated_at timestamptz not null default now()
);

-- The games are kinds of board.
alter table boards drop constraint if exists boards_kind_check;
alter table boards add constraint boards_kind_check check (kind in (
  'todo', 'pack', 'trip', 'wish', 'car', 'split',
  'meals', 'check', 'postcards', 'budget', 'fuel', 'journal', 'bestof',
  'plates', 'bingo', 'alpha', 'cows', 'chains', 'guess', 'county', 'trivia', 'squares',
  'ttt', 'four', 'duel', 'hotcold', 'twenty', 'wyrroad', 'wyr'
));
