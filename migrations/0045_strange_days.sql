-- Cryptid Hunt's Strange Days: one newspaper clipping a day at most, per person.
create table if not exists strange_clippings (
  user_id text not null,
  day text not null,
  event_id text not null,
  collected_at timestamptz not null default now(),
  primary key (user_id, day)
);
create index if not exists strange_clippings_user on strange_clippings (user_id, collected_at);
