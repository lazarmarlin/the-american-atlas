-- City squares: how often new squares deal a card (1 = the usual; 0.5 = half as often, 2.5 = lots more).
alter table square_games add column if not exists card_rate real;
