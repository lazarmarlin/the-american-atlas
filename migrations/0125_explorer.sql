-- Explorer mode (src/lib/explorer-*.ts).

-- What a place looks like now, as people who went say: standing, falling apart, collapsed, gone,
-- fenced off, posted, restored, open to visitors. A timeline of decay, and a warning for the next one.
create table if not exists explorer_reports (
  id text primary key,
  place_id text not null,
  user_id text not null,
  state text not null check (state in ('standing', 'crumbling', 'collapsed', 'gone', 'fenced', 'posted', 'restored', 'open')),
  note text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists explorer_reports_place on explorer_reports (place_id, created_at desc);
create index if not exists explorer_reports_user on explorer_reports (user_id, created_at desc);

-- A safety check-in: going in somewhere, a friend to tell, and when you'll be out. Past that without
-- checking out, the friend gets your last location (explorer-checkin.ts, swept from the phones'
-- background check).
create table if not exists explorer_checkins (
  id text primary key,
  user_id text not null,
  friend_id text not null,
  place_id text,
  place_name text not null,
  -- The explorer's time zone (IANA), so "back by 3:40 PM" means their 3:40.
  zone text not null default 'America/New_York',
  lat double precision,
  lon double precision,
  started_at timestamptz not null default now(),
  due_at timestamptz not null,
  last_lat double precision,
  last_lon double precision,
  last_at timestamptz,
  done_at timestamptz,
  alerted_at timestamptz
);
create index if not exists explorer_checkins_open on explorer_checkins (due_at) where done_at is null and alerted_at is null;
create index if not exists explorer_checkins_user on explorer_checkins (user_id, started_at desc);
