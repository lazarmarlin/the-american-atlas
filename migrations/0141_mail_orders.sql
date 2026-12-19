-- Mail orders (the station's computer and the catalog, lib/bounty.ts mailOrder): paid when ordered,
-- on your porch the next morning, handed over the next time you're home.
create table if not exists hunt_mail (
  id text primary key,
  user_id text not null,
  item text not null,
  brand text,
  price integer not null,
  shop text not null,
  created_at timestamptz not null default now(),
  arrives_at timestamptz not null,
  delivered_at timestamptz
);
create index if not exists hunt_mail_user on hunt_mail (user_id, delivered_at);
