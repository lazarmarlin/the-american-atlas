-- Where you'd read a chat up to before you opened it this time (messages.ts › listThread): what came
-- in after it is new to you, so its sky reactions play when you open the chat. read_at moves on with
-- every check while the chat is open; this one stays put through the burst of checks as it opens.
alter table message_reads add column if not exists seen_before timestamptz;
