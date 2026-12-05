-- Cryptid Hunt's seasonal events (hunt-events.ts): stickers and map characters earned, kept for good.
create table if not exists event_unlocks (
  user_id text not null,
  reward text not null,
  event_id text not null,
  year integer not null,
  created_at timestamptz not null default now(),
  primary key (user_id, reward)
);
