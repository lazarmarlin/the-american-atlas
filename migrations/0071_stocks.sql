-- The Exchange, part two. Shares you own, and each day's net buying and selling per ticker by each
-- player (capped), which nudges the next day's close (exchange.ts pushFrom).
create table if not exists hunt_shares (
  user_id text not null,
  sym text not null,
  shares integer not null default 0 check (shares >= 0),
  spent integer not null default 0,
  primary key (user_id, sym)
);
create table if not exists hunt_demand (
  day integer not null,
  sym text not null,
  user_id text not null,
  net integer not null default 0,
  primary key (day, sym, user_id)
);
create index if not exists hunt_demand_day on hunt_demand (day);
