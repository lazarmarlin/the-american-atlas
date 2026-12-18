-- "Not sure where to go?" with AI (src/lib/trip-ideas-ai.ts): one row per ask, for the daily cap.
create table if not exists trip_idea_asks (
  user_id text not null,
  created_at timestamptz not null default now()
);
create index if not exists trip_idea_asks_user_time on trip_idea_asks (user_id, created_at);
