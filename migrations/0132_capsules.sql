-- Time capsules and geo-drops (src/lib/capsules.ts): a chat message whose words are locked with
-- a key kept here until it may open (a time, or the friend standing at a place). The message
-- itself carries only the locked words; this row never holds them.
create table if not exists capsules (
  id text primary key,
  from_id text not null,
  -- The chat, as the sender sees it: a friend's id, or a group's.
  thread_kind text not null check (thread_kind in ('friend', 'group')),
  thread_id text not null,
  kind text not null check (kind in ('time', 'place', 'letter')),
  unlock_at timestamptz,
  lat double precision,
  lon double precision,
  radius_m integer,
  place text not null default '',
  key text not null,
  opened_at timestamptz,
  opened_by text,
  created_at timestamptz not null default now()
);
create index if not exists capsules_to on capsules (thread_kind, thread_id) where opened_at is null;
