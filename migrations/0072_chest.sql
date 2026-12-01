-- Your chest at home: things you can't carry, kept for later. Opened only at your home (home.ts).
create table if not exists hunt_chest (
  user_id text not null,
  item text not null,
  n integer not null default 0 check (n >= 0),
  primary key (user_id, item)
);
