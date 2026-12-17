-- The live pointer while someone draws on a chat (src/components/chat-ink.tsx): their stroke so far,
-- carried by the chat's presence beat and kept a few seconds. Sealed like messages in friend chats.
alter table chat_presence add column if not exists pointer text;
alter table chat_presence add column if not exists pointer_at timestamptz;
