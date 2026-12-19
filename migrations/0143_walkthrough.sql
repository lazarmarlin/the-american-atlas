-- The first-day walkthrough's gift (lib/hunt.ts walkthroughGift): Hal's binoculars, once.
create table if not exists hunt_walkthrough (
  user_id text primary key,
  gift_at timestamptz not null default now()
);
