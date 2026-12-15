-- The classic chat games: Hangman, Dots and boxes, Checkers, Reversi, Mancala, Memory match,
-- Code breaker, Word chain, Categories, Word grid and Road dice (src/lib/classic-games.ts).
alter table boards drop constraint if exists boards_kind_check;
alter table boards add constraint boards_kind_check check (kind in (
  'todo', 'pack', 'trip', 'wish', 'finder', 'collect', 'along', 'reach', 'today', 'car', 'split',
  'meals', 'check', 'postcards', 'budget', 'fuel', 'journal', 'bestof',
  'plates', 'bingo', 'alpha', 'cows', 'chains', 'guess', 'county', 'trivia', 'squares',
  'ttt', 'four', 'duel', 'hotcold', 'twenty', 'wyrroad', 'wyr', 'roadtrivia', 'draw', 'ships', 'madlibs', 'quiz',
  'explore', 'lyrics',
  'hangman', 'dots', 'checkers', 'reversi', 'mancala', 'memory', 'codes', 'wordchain', 'categories', 'wordgrid', 'dice'
));
