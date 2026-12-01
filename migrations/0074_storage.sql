-- Furniture your home can't hold, kept at Ridgeway Self-Storage, and its bill (every two weeks).
create table if not exists hunt_storage (
  user_id text not null,
  decor text not null,
  primary key (user_id, decor)
);
create table if not exists hunt_storage_bill (
  user_id text primary key,
  next_due timestamptz not null,
  overdue boolean not null default false
);
