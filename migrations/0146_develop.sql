-- Developing a photo in the darkroom (lib/bounty.ts developPhoto): once per photo, how it was done.
alter table cryptid_photos add column if not exists developed text;
