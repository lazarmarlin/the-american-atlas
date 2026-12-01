-- Speed limits on money actions: hits per player, per action, per time window
-- (`blocked`: tries past the limit, for the admin view). Old windows are swept.
create table if not exists hunt_rate (
  user_id text not null,
  action text not null,
  win bigint not null,
  n integer not null default 0,
  blocked integer not null default 0,
  primary key (user_id, action, win)
);
create index if not exists hunt_rate_win on hunt_rate (win);
create index if not exists hunt_rate_blocked on hunt_rate (blocked) where blocked > 0;
