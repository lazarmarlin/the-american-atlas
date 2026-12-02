-- Hedge funds (hedge-funds.ts, funds.ts).

-- Your units in the house funds. fund: "sasquatch", "inverse", "arb", "lazy", or "ponzi:<era>".
create table if not exists hunt_fund_units (
  user_id text not null,
  fund text not null,
  units double precision not null default 0,
  cost_cents bigint not null default 0,
  locked_until timestamptz not null default now(),
  primary key (user_id, fund)
);

-- Player-run funds: a pool of friends' money that its manager trades on the Exchange.
create table if not exists hunt_pfunds (
  id text primary key,
  manager_id text not null,
  name text not null,
  cash_cents bigint not null default 0,
  units double precision not null default 0,
  created_at timestamptz not null default now(),
  closed_at timestamptz
);
create unique index if not exists hunt_pfunds_open_manager on hunt_pfunds (manager_id) where closed_at is null;

create table if not exists hunt_pfund_shares (
  fund_id text not null,
  sym text not null,
  shares integer not null default 0,
  spent_cents bigint not null default 0,
  primary key (fund_id, sym)
);

create table if not exists hunt_pfund_units (
  fund_id text not null,
  user_id text not null,
  units double precision not null default 0,
  cost_cents bigint not null default 0,
  locked_until timestamptz not null default now(),
  primary key (fund_id, user_id)
);
create index if not exists hunt_pfund_units_user on hunt_pfund_units (user_id);
