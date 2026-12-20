-- Living sky effects each person has turned on (sky-share.ts). In a chat, an effect shows for
-- everyone if anyone in it has it on.
create table if not exists sky_options (
  user_id text primary key,
  opts text[] not null default '{}',
  updated_at timestamptz not null default now()
);
-- A shooting star sent across the chat's sky (it rides the chat's heartbeat for a few seconds).
alter table chat_presence add column if not exists star_at timestamptz;
alter table chat_presence add column if not exists star_x real;
