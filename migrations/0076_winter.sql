-- Winter (hunt-sky.ts): snow on the ground, and lakes frozen after a few days below freezing.
alter table hunt_weather add column if not exists snow_cover boolean not null default false;
alter table hunt_weather add column if not exists frozen boolean not null default false;
