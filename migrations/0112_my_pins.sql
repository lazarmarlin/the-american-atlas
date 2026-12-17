-- Your own pins: any spot you want to remember, with a name, a color and a note. Only you see
-- them, and they don't count toward places, points or badges (those are the atlas's own places).
create table if not exists my_pins (
  id text primary key,
  user_id text not null,
  name text not null,
  color text not null,
  note text not null default '',
  lat double precision not null,
  lon double precision not null,
  created_at timestamptz not null default now()
);
create index if not exists my_pins_user on my_pins (user_id);
