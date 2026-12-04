-- The weekly batch's pictures are drawn after the pack goes up, a few at a time (squatch-gen.server.ts):
-- what's still to draw, when it was last tried, and what went wrong.
alter table sq_weeks add column if not exists art_left jsonb;
alter table sq_weeks add column if not exists art_at timestamptz;
alter table sq_weeks add column if not exists art_note text;
