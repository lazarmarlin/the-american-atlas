-- Your glossary (src/lib/glossary.ts): words, names and places you've noted, with what they mean, who
-- they are or where. Only you see yours; in any chat, where one comes up, it's marked and tappable.
create table if not exists glossary (
  id text primary key,
  user_id text not null,
  term text not null,
  kind text not null check (kind in ('person', 'place', 'thing')),
  note text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists glossary_term on glossary (user_id, lower(term));
