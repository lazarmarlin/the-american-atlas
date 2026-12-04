-- Messages brought in from a Signal backup (chat-backup.ts › importToThread): who added them
-- (imported_by, also allowed to delete them) and the sender's name as it was in Signal (orig_name).
-- They keep their Signal dates, and don't count as unread or toward streaks.
alter table messages add column if not exists imported_by text;
alter table messages add column if not exists orig_name text;
alter table group_messages add column if not exists imported_by text;
alter table group_messages add column if not exists orig_name text;
create index if not exists messages_imported_by on messages (imported_by) where imported_by is not null;
create index if not exists group_messages_imported_by on group_messages (imported_by) where imported_by is not null;
