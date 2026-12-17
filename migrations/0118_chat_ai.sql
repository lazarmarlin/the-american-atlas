-- Ask AI in chats (src/lib/chat-ai.ts): each answer is kept, and an "ai" message is a card made from one.
create table if not exists chat_ai_asks (
  id text primary key,
  user_id text not null,
  question text not null,
  answer text not null,
  sources jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists chat_ai_asks_user_idx on chat_ai_asks (user_id, created_at desc);

alter table messages drop constraint if exists messages_kind_check;
alter table messages add constraint messages_kind_check
  check (kind in ('text', 'link', 'photo', 'place', 'trip', 'trail', 'here', 'day', 'voice', 'board', 'poll', 'where', 'sticker', 'video', 'file', 'ai'));

alter table group_messages drop constraint if exists group_messages_kind_check;
alter table group_messages add constraint group_messages_kind_check
  check (kind in ('text', 'link', 'photo', 'place', 'trip', 'trail', 'here', 'day', 'voice', 'board', 'poll', 'where', 'sticker', 'video', 'file', 'ai'));
