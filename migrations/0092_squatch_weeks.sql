-- Squatchslist's weekly batches (squatch-gen.server.ts): one a week, made once.
create table if not exists sq_weeks (
  week integer primary key,
  state text not null default 'making',
  at timestamptz not null default now(),
  note text
);
