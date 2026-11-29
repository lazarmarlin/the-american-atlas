-- Chat touches: a crying reaction (😢), and editing your own messages.
alter table message_reactions drop constraint if exists message_reactions_mark_check;
alter table message_reactions add constraint message_reactions_mark_check
  check (mark in ('up', 'heart', 'cry', 'pin', 'wave', 'been', 'car'));

-- Editing your own text messages: when it was last changed (null = never edited).
alter table messages add column if not exists edited_at timestamptz;
alter table group_messages add column if not exists edited_at timestamptz;
