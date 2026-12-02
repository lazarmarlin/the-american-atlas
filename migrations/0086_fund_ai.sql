-- The hedge funds' AI posts (critter-ai.ts): a morning and an evening batch a day, made once.
create table if not exists critter_fund_ai (
  day integer not null,
  part text not null,
  state text not null default 'making',
  at timestamptz not null default now(),
  primary key (day, part)
);
