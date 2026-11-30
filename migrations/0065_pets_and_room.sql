-- Your field station's room (what's in each slot) and your pets.
alter table hunt_wallet add column if not exists room jsonb;
create table if not exists hunt_pets (
  id text primary key,
  user_id text not null,
  species text not null,
  name text not null,
  coat text not null default 'natural',
  accessory text not null default 'none',
  fed_at timestamptz,
  active boolean not null default false,
  adopted_at timestamptz not null default now()
);
create index if not exists hunt_pets_user on hunt_pets (user_id);
