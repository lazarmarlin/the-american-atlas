-- Write-ups an AI made for places with nothing written about them anywhere else (src/lib/write-up-ai.ts).
-- One per place and name, shared by everyone, so each place is looked up once. text null: looked, found nothing.
create table if not exists place_writeups (
  place_key text primary key,
  text text,
  sources jsonb not null default '[]',
  made_by text,
  made_at timestamptz not null default now()
);
create index if not exists place_writeups_made on place_writeups (made_at);
create index if not exists place_writeups_by on place_writeups (made_by, made_at);
