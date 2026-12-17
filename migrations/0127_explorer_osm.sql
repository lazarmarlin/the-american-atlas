-- Abandoned buildings from OpenStreetMap (explorer mode), looked up an area at a time through
-- overpass.ch and kept: the area's list, and each place on its own (so saving one, reporting on it
-- or checking in there can find it again).
create table if not exists explorer_osm_tiles (
  tile text primary key,
  places jsonb not null default '[]'::jsonb,
  fetched_at timestamptz not null default now()
);
create table if not exists explorer_osm_places (
  id text primary key,
  name text not null,
  state text not null,
  lat double precision not null,
  lon double precision not null,
  what text not null,
  access text not null default 'check',
  tile text not null
);
