-- How far away your friends are. Off until you switch it on. Only a rough spot is kept
-- (rounded to about half a mile), friends get a distance and never the spot, and turning
-- it off forgets the spot. `unit` is how your friends see it: miles, or bananas, or…
create table if not exists friend_distance (
  user_id text primary key,
  share boolean not null default false,
  unit text not null default 'miles',
  lat double precision,
  lon double precision,
  updated_at timestamptz
);
