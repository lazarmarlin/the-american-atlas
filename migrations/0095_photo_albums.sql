-- Several photos sent together show as one album in the chat (messages.ts): they share an album id.
alter table messages add column if not exists album text;
alter table group_messages add column if not exists album text;
