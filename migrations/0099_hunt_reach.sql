-- How far a place's pickup reaches (hunt-reach.ts): a big store's whole building, not just its middle.
-- Looked up once per place from its building outline on OpenStreetMap.
create table if not exists cryptid_reach (
  supply_id text primary key,
  feet integer not null,
  looked_at timestamptz not null default now()
);
-- Where a pickup started, so the finish can tell you weren't driving past (over 15 mph).
alter table cryptid_pickups add column if not exists start_lat double precision;
alter table cryptid_pickups add column if not exists start_lon double precision;
