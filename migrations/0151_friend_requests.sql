-- Friend requests, one-time invites and blocks (src/lib/friend-requests.ts).
-- Only new tables and fields: older apps keep working.

-- Asked through someone's public link (friend_links), waiting for a yes. A no is kept (declined_at),
-- so the same person asking again straight away doesn't come back up.
create table if not exists friend_requests (
  from_id text not null,
  to_id text not null,
  created_at timestamptz not null default now(),
  declined_at timestamptz,
  primary key (from_id, to_id),
  check (from_id <> to_id)
);
create index if not exists friend_requests_to on friend_requests (to_id, created_at desc);

-- An invite link for one person: works once, for 7 days, and adds them straight away.
create table if not exists friend_invites (
  code text primary key,
  user_id text not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  used_by text,
  used_at timestamptz
);
create index if not exists friend_invites_user on friend_invites (user_id, created_at desc);

-- user_id doesn't want to hear from blocked_id. Nobody is told.
create table if not exists blocks (
  user_id text not null,
  blocked_id text not null,
  created_at timestamptz not null default now(),
  primary key (user_id, blocked_id),
  check (user_id <> blocked_id)
);
create index if not exists blocks_blocked on blocks (blocked_id);

-- "Show friends the dates I visited", turned off.
alter table profiles add column if not exists hide_visit_dates boolean not null default false;

-- A game called off with no result (someone left the board): when, and who left.
alter table board_play add column if not exists closed_at timestamptz;
alter table board_play add column if not exists closed_by text;
