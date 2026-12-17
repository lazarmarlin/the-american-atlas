-- Scratch-to-reveal photos (src/lib/photo-reveal.ts): how much of a photo each person has
-- scratched off, so the sender sees "80% revealed". No picture here, just the number.
create table if not exists photo_reveals (
  message_id text not null,
  user_id text not null,
  pct integer not null default 0,
  updated_at timestamptz not null default now(),
  primary key (message_id, user_id)
);
