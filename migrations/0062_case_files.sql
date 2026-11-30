-- Case files closed: a plaque per creature.
create table if not exists case_files (
  user_id text not null,
  kind text not null,
  closed_at timestamptz not null default now(),
  primary key (user_id, kind)
);
