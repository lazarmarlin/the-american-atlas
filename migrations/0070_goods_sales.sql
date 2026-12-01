-- Things built on the phone (lenses, radars, trail cam rigs) sold to the Exchange: counted per day,
-- since the server can't see them, so a day's sales can't pass what a day's building could make.
create table if not exists hunt_crafted_sales (
  user_id text not null,
  day integer not null,
  kind text not null,
  n integer not null default 0,
  primary key (user_id, day, kind)
);
