-- Cryptid Hunt money (Bounty Bucks, game money only) and film.
-- Wallet: your cash and film (shots left; a roll is 12). Ledger: every change, with why.
create table if not exists hunt_wallet (
  user_id text primary key,
  cash integer not null default 0,
  film integer not null default 0,
  coupon_at timestamptz
);
create table if not exists hunt_ledger (
  id text primary key,
  user_id text not null,
  amount integer not null,
  film integer not null default 0,
  reason text not null,
  ref text,
  at timestamptz not null default now()
);
create index if not exists hunt_ledger_user on hunt_ledger (user_id, at desc);
create index if not exists hunt_ledger_reason on hunt_ledger (reason, at desc);
-- Each catch's photo: its hidden quality (1-100, never sent to the phone yet) and, once sold, to whom.
create table if not exists cryptid_photos (
  specimen_id text primary key,
  user_id text not null,
  kind text not null,
  quality integer not null,
  clear boolean not null,
  filed_at timestamptz not null default now(),
  sold_at timestamptz,
  sold_to text,
  sold_for integer
);
create index if not exists cryptid_photos_user on cryptid_photos (user_id);
create index if not exists cryptid_photos_sold on cryptid_photos (kind, sold_at) where sold_at is not null;
