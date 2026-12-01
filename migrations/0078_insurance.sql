-- Gear insurance (insurance.ts): a week's policy against the weather wrecking your gear.
create table if not exists hunt_insurance (
  user_id text primary key,
  until timestamptz not null,
  claims integer not null default 0,
  premium integer not null default 0
);
