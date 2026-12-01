-- Where you live: set by you, seen only by you (never shared with friends). The game reads it to
-- know when you're home (your chest opens only there). moved_at limits how often it can move.
create table if not exists user_home (
  user_id text primary key,
  lat double precision,
  lon double precision,
  how text,
  set_at timestamptz,
  moved_at timestamptz
);
