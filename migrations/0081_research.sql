-- The Bureau research tree (research.ts): what you've learned.
create table if not exists hunt_research (
  user_id text not null,
  node text not null,
  at timestamptz not null default now(),
  primary key (user_id, node)
);
