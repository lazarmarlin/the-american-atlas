-- Your own stickers (my-stickers.ts): pictures you've made into stickers, to send in any chat.
create table if not exists my_stickers (
  id text primary key,
  user_id text not null,
  -- Where the picture's kept (R2, or the data URL itself when R2 isn't set up).
  image text not null,
  created_at timestamptz not null default now()
);
create index if not exists my_stickers_user on my_stickers (user_id, created_at desc);
