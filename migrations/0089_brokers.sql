-- The brokers (brokers.ts, broker-desk.ts): short positions, puts, and what you owe a broker.
create table if not exists broker_short (
  id text primary key,
  user_id text not null,
  broker text not null,
  asset text not null,
  era integer,
  units integer not null,
  entry double precision not null,
  collateral_cents bigint not null,
  risk integer not null,
  opened_at timestamptz not null default now(),
  checked_at timestamptz not null default now(),
  closed_at timestamptz,
  exit double precision,
  returned_cents bigint,
  how text
);
create index if not exists broker_short_user on broker_short (user_id, closed_at);
create table if not exists broker_put (
  id text primary key,
  user_id text not null,
  broker text not null,
  asset text not null,
  era integer,
  units integer not null,
  strike double precision not null,
  premium_cents bigint not null,
  expires_day integer not null,
  bought_at timestamptz not null default now(),
  settled_at timestamptz,
  paid_cents bigint
);
create index if not exists broker_put_user on broker_put (user_id, settled_at);
create table if not exists broker_debt (
  user_id text not null,
  broker text not null,
  cents bigint not null default 0,
  primary key (user_id, broker)
);
