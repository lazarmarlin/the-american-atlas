-- Brand life (brand-events.ts, brand-life.ts): sponsors, recalls, dividends, reviews.

-- Catches made with a brand's kit along (toward a sponsor's offer).
create table if not exists hunt_brand_catches (
  user_id text not null,
  brand text not null,
  n integer not null default 0,
  primary key (user_id, brand)
);

-- Your sponsor (one at a time). paid_week: the last market week its stipend was paid.
create table if not exists hunt_sponsor (
  user_id text primary key,
  brand text not null,
  since timestamptz not null default now(),
  paid_week integer not null default 0
);

-- A recall you've sent gear back for (one per recall week).
create table if not exists hunt_recall_claims (
  user_id text not null,
  week integer not null,
  brand text not null,
  paid integer not null,
  at timestamptz not null default now(),
  primary key (user_id, week)
);

-- Dividends: the holders of a brand's stock on its earnings day (taken once, by the first request
-- after the report), each paid when they next look.
create table if not exists hunt_dividend_days (
  sym text not null,
  day integer not null,
  primary key (sym, day)
);
create table if not exists hunt_dividends (
  user_id text not null,
  sym text not null,
  day integer not null,
  cents integer not null,
  paid boolean not null default false,
  primary key (user_id, sym, day)
);

-- Gear reviews you post on Critter.
create table if not exists critter_reviews (
  id text primary key,
  user_id text not null,
  kind text not null,
  brand text not null,
  stars integer not null,
  text text not null,
  at timestamptz not null default now()
);
create index if not exists critter_reviews_user on critter_reviews (user_id, at desc);
