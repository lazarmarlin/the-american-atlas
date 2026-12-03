-- Jobs at the places in town (town-places.ts, town-jobs.ts): one a place a day, done once.
create table if not exists town_job (
  user_id text not null,
  day integer not null,
  place text not null,
  job text not null,
  primary key (user_id, day, place)
);
