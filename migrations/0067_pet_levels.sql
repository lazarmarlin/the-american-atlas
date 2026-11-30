-- Pets level up (XP from hunting together), and can be listed on the friends market.
alter table hunt_pets add column if not exists xp integer not null default 0;
alter table hunt_pets add column if not exists listed boolean not null default false;
