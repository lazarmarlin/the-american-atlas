-- What each player sold on the Exchange, per item per day: for each item's daily limit
-- (exchange.ts saleLimit), which also looks at what you sold yesterday.
create table if not exists hunt_sales (
  user_id text not null,
  day integer not null,
  item text not null,
  n integer not null default 0,
  primary key (user_id, day, item)
);

-- Stock profits as they happen, and the wealth tax that a quick fortune can bring on (stocks.ts).
create table if not exists hunt_gains (
  user_id text not null,
  at timestamptz not null default now(),
  profit integer not null
);
create index if not exists hunt_gains_user on hunt_gains (user_id, at);
create table if not exists hunt_tax (
  user_id text primary key,
  due integer not null,
  state text not null,
  started timestamptz not null default now(),
  until timestamptz
);
