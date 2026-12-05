-- Link previews (link-preview.ts): a page's title, site and picture, by a hash of its address, for a
-- week. Links in encrypted chats aren't kept here.
create table if not exists link_previews (
  key text primary key,
  title text not null default '',
  site text not null default '',
  image text,
  fetched_at timestamptz not null default now()
);
