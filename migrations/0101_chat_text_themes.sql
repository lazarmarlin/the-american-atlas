-- Text colors in chat bubbles (shared with the other phone like the bubble colors), and themes you
-- save to your account to use in any chat (chat-theme.ts › saveMyTheme).
alter table chat_themes add column if not exists mine_text text;
alter table chat_themes add column if not exists their_text text;
create table if not exists saved_chat_themes (
  user_id text not null,
  id text not null,
  name text not null,
  look jsonb not null,
  created_at timestamptz not null default now(),
  primary key (user_id, id)
);
