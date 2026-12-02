-- Running storylines (storylines.ts, story.ts): the clues you've found in each story, the theory
-- you picked, and whether you've been paid for getting it right.
create table if not exists hunt_story (
  user_id text not null,
  story text not null,
  clues text not null default '',
  theory text,
  theory_at timestamptz,
  paid boolean not null default false,
  primary key (user_id, story)
);
