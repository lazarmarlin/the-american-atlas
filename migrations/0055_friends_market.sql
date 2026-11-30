-- The friends market: photos and film for sale to your friends.
-- A photo's owner is cryptid_photos.user_id (a bought photo isn't the buyer's catch);
-- `image` is the bought photo's picture (in R2), `listed` while it's up for sale.
alter table cryptid_photos add column if not exists listed boolean not null default false;
alter table cryptid_photos add column if not exists image text;
create table if not exists market_listings (
  id text primary key,
  seller_id text not null,
  what text not null,
  specimen_id text,
  rolls integer,
  price integer not null,
  image text,
  thumb text,
  info jsonb,
  created_at timestamptz not null default now(),
  sold_at timestamptz,
  buyer_id text,
  closed_at timestamptz
);
create index if not exists market_listings_seller on market_listings (seller_id, created_at desc);
create index if not exists market_listings_open on market_listings (created_at desc) where sold_at is null and closed_at is null;
