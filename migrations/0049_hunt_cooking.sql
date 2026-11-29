-- Cryptid Hunt: bait is cooked from ingredients now. A bag item can also be 'ing:<ingredient>' or 'spec:<local specialty>'.
-- Bait on the stove: 20 minutes, then it goes into the bag (collected the next time the bag is read).
create table if not exists cryptid_cooking (
  id text primary key,
  user_id text not null,
  food text not null,
  started_at timestamptz not null default now(),
  collected_at timestamptz
);
create index if not exists cryptid_cooking_user on cryptid_cooking (user_id, started_at desc);
