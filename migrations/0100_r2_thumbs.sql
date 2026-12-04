-- Chat photo previews can be kept on R2 too (imported ones are): "r2:thumb/…" in the thumb column.
-- The weekly sweep looks them up by these (only rows whose preview is on R2).
create index if not exists messages_thumb_r2 on messages (thumb) where thumb like 'r2:%';
create index if not exists group_messages_thumb_r2 on group_messages (thumb) where thumb like 'r2:%';
