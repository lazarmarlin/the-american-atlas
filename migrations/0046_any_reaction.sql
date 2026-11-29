-- Chat reactions: besides the built-in names, any single emoji from a person's own reaction row
-- (the server checks it really is one emoji).
alter table message_reactions drop constraint if exists message_reactions_mark_check;
alter table message_reactions add constraint message_reactions_mark_check
  check (mark in ('up', 'heart', 'cry', 'pin', 'wave', 'been', 'car') or char_length(mark) between 1 and 16);
