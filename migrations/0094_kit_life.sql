-- Kit wear and model years (kit-life.ts): one row per piece of kit you own.
create table if not exists kit_life (
  user_id text not null,
  kind text not null,
  model integer not null,
  uses integer not null default 0,
  brand text,
  primary key (user_id, kind)
);
