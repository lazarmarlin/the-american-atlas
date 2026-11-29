-- Cryptid Hunt levels: XP beyond catches (a clear photo, a trail cam sighting, a newspaper tip
-- followed), one row per thing so nothing counts twice. Catches, first-of-a-kind, streaks and
-- Strange Days clippings are counted from their own tables.
create table if not exists cryptid_xp (
  user_id text not null,
  source text not null,
  ref text not null,
  xp integer not null,
  at timestamptz not null default now(),
  primary key (user_id, source, ref)
);
create index if not exists cryptid_xp_user on cryptid_xp (user_id, at desc);
-- How long this dish takes (quicker at higher levels); null: the usual 20 minutes.
alter table cryptid_cooking add column if not exists ms integer;
