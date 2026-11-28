-- Pictures and voice notes moving to Cloudflare R2 (src/lib/files.server.ts):
-- the move of old inline files and the weekly sweep run a little at a time,
-- and remember here where they got to (and that only one runs at once).
create table if not exists file_chores (
  name text primary key,
  ran_at timestamptz,
  cursor text,
  locked_until timestamptz
);
