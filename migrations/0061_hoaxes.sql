-- Hoaxes: staged photos (a costume from the outfitters). They pass for real photos until
-- someone catches them; whoever staged it loses credibility, which sets what buyers pay you.
create table if not exists hoax_photos (
  id text primary key,
  user_id text not null,
  kind text not null,
  created_at timestamptz not null default now()
);
alter table cryptid_photos add column if not exists hoax boolean not null default false;
alter table cryptid_photos add column if not exists hoaxer text;
alter table cryptid_photos add column if not exists exposed boolean not null default false;
alter table hunt_wallet add column if not exists cred integer not null default 50;
