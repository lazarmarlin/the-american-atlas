-- Google Photos (src/lib/google-photos.ts): your link to Google Photos, used only to open its
-- picker and fetch the photos you pick. Removed when you disconnect.
create table if not exists google_photos_links (
  user_id text primary key,
  access_token text not null,
  refresh_token text,
  expires_at timestamptz not null,
  updated_at timestamptz not null default now()
);

-- A connect in progress: which account the answer from Google belongs to, and whether to hand
-- back to the phone app. Kept 15 minutes.
create table if not exists google_photos_states (
  state text primary key,
  user_id text not null,
  native boolean not null default false,
  created_at timestamptz not null default now()
);
