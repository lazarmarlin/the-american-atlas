-- Bureau contracts (contracts.ts): the one you've taken, and the ones you've finished.
create table if not exists hunt_contracts (
  user_id text not null,
  contract text not null,
  taken_at timestamptz not null default now(),
  done_at timestamptz,
  dropped boolean not null default false,
  primary key (user_id, contract)
);
create index if not exists hunt_contracts_open on hunt_contracts (user_id) where done_at is null and not dropped;
