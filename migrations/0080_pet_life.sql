-- Pets' lives (station.ts): how close you are (bond, and when you last played), and a rare look
-- some strays and deliveries are born with.
alter table hunt_pets add column if not exists bond integer not null default 50;
alter table hunt_pets add column if not exists played_at timestamptz;
alter table hunt_pets add column if not exists variant text;
