-- Pets arriving other ways: the [Cat] Delivery System (checked once a day) and strays in town.
create table if not exists hunt_deliveries (
  user_id text not null,
  day integer not null,
  pet_id text,
  primary key (user_id, day)
);
create table if not exists hunt_strays (
  user_id text not null,
  place_id text not null,
  win integer not null,
  pet_id text,
  primary key (user_id, place_id, win)
);
alter table hunt_pets add column if not exists origin text not null default 'shop';
