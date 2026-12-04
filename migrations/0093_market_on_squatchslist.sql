-- The friends market moves onto Squatchslist (anyone can buy), and townsfolk make offers and buy.
alter table market_listings add column if not exists buyer_npc text;
create table if not exists market_offers (
  id text primary key,
  listing_id text not null,
  who text not null,
  price integer not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  state text not null default 'open'
);
create index if not exists market_offers_listing on market_offers (listing_id, created_at desc);
