-- City squares, Chain race: the first start edge, nearest whoever opened the game first (null: west/north).
alter table square_games add column if not exists start_side text;
