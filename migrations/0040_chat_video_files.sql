-- Videos and files in chats (src/lib/messages.ts): the phone uploads them
-- straight to R2 (src/lib/files.server.ts) and the message keeps "r2:<key>"
-- in image, a poster in thumb (videos), and the name, type and size in body.

alter table messages drop constraint if exists messages_kind_check;
alter table messages add constraint messages_kind_check
  check (kind in ('text', 'link', 'photo', 'place', 'trip', 'trail', 'here', 'day', 'voice', 'board', 'poll', 'where', 'sticker', 'video', 'file'));

alter table group_messages drop constraint if exists group_messages_kind_check;
alter table group_messages add constraint group_messages_kind_check
  check (kind in ('text', 'link', 'photo', 'place', 'trip', 'trail', 'here', 'day', 'voice', 'board', 'poll', 'where', 'sticker', 'video', 'file'));
