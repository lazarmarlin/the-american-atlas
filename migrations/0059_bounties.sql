-- Wanted posters: who's been paid for which (each poster pays a player once).
create table if not exists bounty_claims (
  user_id text not null,
  bounty_id text not null,
  specimen_id text not null,
  reward integer not null,
  at timestamptz not null default now(),
  primary key (user_id, bounty_id)
);
