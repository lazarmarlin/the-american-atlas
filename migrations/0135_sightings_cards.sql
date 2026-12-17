-- SIGHTINGS, the cryptid card game (src/lib/sightings): cards pulled from packs, packs opened, and
-- saved decks. Starter decks and cards for cryptids caught in the Hunt aren't stored here: they're
-- worked out (collection.ts), so they can't drift from the catches.
create table if not exists sightings_cards (
  user_id text not null,
  card_id text not null,
  count integer not null default 0,
  primary key (user_id, card_id)
);
create table if not exists sightings_packs (
  user_id text primary key,
  opened integer not null default 0
);
create table if not exists sightings_decks (
  id text primary key,
  user_id text not null,
  name text not null,
  cards jsonb not null,
  updated_at timestamptz not null default now()
);
create index if not exists sightings_decks_user on sightings_decks (user_id, updated_at desc);

-- A Sightings match is a board (a chat game).
alter table boards drop constraint if exists boards_kind_check;
alter table boards add constraint boards_kind_check check (kind in (
  'todo', 'pack', 'trip', 'wish', 'finder', 'collect', 'along', 'reach', 'today', 'car', 'split',
  'meals', 'check', 'postcards', 'budget', 'fuel', 'journal', 'bestof',
  'plates', 'bingo', 'alpha', 'cows', 'chains', 'guess', 'county', 'trivia', 'squares',
  'ttt', 'four', 'duel', 'hotcold', 'twenty', 'wyrroad', 'wyr', 'roadtrivia', 'draw', 'ships', 'madlibs', 'quiz',
  'explore', 'lyrics',
  'hangman', 'dots', 'checkers', 'reversi', 'mancala', 'memory', 'codes', 'wordchain', 'categories', 'wordgrid', 'dice',
  'sightings'
));
