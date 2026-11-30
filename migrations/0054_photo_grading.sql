-- Grading (the Bureau's slabs) and photo counter touch-ups, per photo.
alter table cryptid_photos add column if not exists grade real;
alter table cryptid_photos add column if not exists grading_until timestamptz;
alter table cryptid_photos add column if not exists cracks integer not null default 0;
alter table cryptid_photos add column if not exists enhanced integer not null default 0;
-- Photo counters: where and when you had one touched up (one per counter a day).
create table if not exists photo_counter_visits (
  user_id text not null,
  counter_id text not null,
  day integer not null,
  specimen_id text not null,
  points integer not null,
  at timestamptz not null default now(),
  primary key (user_id, counter_id, day)
);
