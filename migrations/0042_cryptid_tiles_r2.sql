-- Cryptid Hunt: an area's spots live in a file on Cloudflare R2 (hunt/tiles/...), mapped by a
-- phone (it asks overpass.ch and uploads) and checked by the server. The row points at the file.
alter table cryptid_spots add column if not exists error text;
alter table cryptid_spots add column if not exists file_key text;
alter table cryptid_spots add column if not exists claimed_by text;
alter table cryptid_spots add column if not exists spots_n integer;
