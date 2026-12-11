-- Squatchslist, fuller (squatch-book.ts): a townsperson's post can carry a picture of its own (a
-- glyph name) when it has nothing to sell, so photos, missed connections and community posts aren't
-- bare text.
alter table sq_posts add column if not exists pic text;

-- Trail cam photos you've kept (bounty.ts fileCamShot): filed like any photo (cryptid_photos, "tc-"
-- ids), so they can be sold to the Bureau (for less: trail cam footage) or listed on Squatchslist.
create table if not exists cam_shots (
  id text primary key,
  user_id text not null,
  kind text not null,
  cam_id text not null,
  taken_at timestamptz not null,
  lat double precision not null,
  lon double precision not null,
  created_at timestamptz not null default now(),
  unique (user_id, cam_id, taken_at)
);
