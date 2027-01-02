-- Star Route: the company's save on your account, so a new phone (or cleared storage) brings it back.
-- The last few versions are kept, in case a bad one gets uploaded. Only the newest is handed back.
create table if not exists star_route_saves (
  id bigint generated always as identity primary key,
  user_id text not null,
  company text not null,
  day integer not null,
  saved_at timestamptz not null default now(),
  -- As the game wrote it (text, so nothing about it is rearranged).
  save text not null
);
create index if not exists star_route_saves_user on star_route_saves (user_id, id desc);
