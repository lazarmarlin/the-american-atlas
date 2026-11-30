-- The weather over each hunt map tile, per two-hour window (asked of Open-Meteo once,
-- so every phone and the server see the same spawns).
create table if not exists hunt_weather (
  tile text not null,
  win integer not null,
  kind text not null,
  windy boolean not null default false,
  at timestamptz not null default now(),
  primary key (tile, win)
);
create index if not exists hunt_weather_at on hunt_weather (at);
