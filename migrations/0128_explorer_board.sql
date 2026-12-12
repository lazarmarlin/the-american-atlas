-- The Explorer board: find abandoned places to visit, research their history, and plan the trip.
alter table boards drop constraint if exists boards_kind_check;
alter table boards add constraint boards_kind_check check (kind in (
  'todo', 'pack', 'trip', 'wish', 'finder', 'collect', 'along', 'reach', 'today', 'car', 'split',
  'meals', 'check', 'postcards', 'budget', 'fuel', 'journal', 'bestof',
  'plates', 'bingo', 'alpha', 'cows', 'chains', 'guess', 'county', 'trivia', 'squares',
  'ttt', 'four', 'duel', 'hotcold', 'twenty', 'wyrroad', 'wyr', 'roadtrivia', 'draw', 'ships', 'madlibs', 'quiz',
  'explore'
));
